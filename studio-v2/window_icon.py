"""Windows shell integration for the local Chromium app window we just launched.

No profile changes, global icon changes or browser automation. We only claim the
single LiveCanvas app window with this launch's temporary random caption. The
launcher keeps its own two HICON resources alive until that app window closes.
"""
import ctypes as C
from ctypes import wintypes as W
from pathlib import Path
import os, subprocess, sys, time, uuid, json, tempfile

ROOT = Path(__file__).resolve().parent
ICON = ROOT / 'LiveCanvas.ico'
APPID = 'Elohim.LiveCanvas.Studio'
P = C.c_void_p
OUT = C.byref
user = C.WinDLL('user32', use_last_error=True)
ole = C.OleDLL('ole32')
shell = C.OleDLL('shell32')
kernel = C.WinDLL('kernel32', use_last_error=True)


def api(lib, name, restype, *args):
    f = getattr(lib, name)
    f.argtypes, f.restype = args, restype
    return f


find = api(user, 'FindWindowW', P, W.LPCWSTR, W.LPCWSTR)
load = api(user,'LoadImageW',P,P,W.LPCWSTR,W.UINT,C.c_int,C.c_int,W.UINT)
send = api(user,'SendMessageTimeoutW',C.c_ssize_t,P,W.UINT,W.WPARAM,W.LPARAM,W.UINT,W.UINT,P)
destroy = api(user,'DestroyIcon',W.BOOL,P)
windowpid = api(user,'GetWindowThreadProcessId',W.DWORD,P,P)
openproc = api(kernel,'OpenProcess',P,W.DWORD,W.BOOL,W.DWORD)
image = api(kernel,'QueryFullProcessImageNameW',W.BOOL,P,W.DWORD,W.LPWSTR,P)
closehandle = api(kernel,'CloseHandle',W.BOOL,P)
stock = api(user,'GetSystemMetrics',C.c_int,C.c_int)


class Value(C.Structure):
    _fields_ = [('vt',W.USHORT),('reserved',W.USHORT*3),('ptr',P),('tail',P)]


def guid(s):
    return (C.c_ubyte*16).from_buffer_copy(uuid.UUID(s).bytes_le)


class Key(C.Structure):
    _fields_ = [('fmtid',C.c_ubyte*16),('pid',W.DWORD)]
    def __init__(self, n):
        super().__init__(guid('9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3'),n)


class Properties:
    def __init__(self, target):
        self.ptr=P()
        iid=guid('886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99')
        if isinstance(target, Path):
            shell.SHGetPropertyStoreFromParsingName(str(target),None,2,OUT(iid),OUT(self.ptr))
        else:
            shell.SHGetPropertyStoreForWindow(P(target),OUT(iid),OUT(self.ptr))
        self.vtable=C.cast(self.ptr,C.POINTER(C.POINTER(P))).contents

    def call(self, n,*args):
        return C.WINFUNCTYPE(C.c_long,P,*([P]*len(args)))(self.vtable[n])(self.ptr,*args)

    def set(self,k,s):
        buf=C.create_unicode_buffer(s)
        v=Value();v.vt=31;v.ptr=C.cast(buf,P).value
        hr=self.call(6,OUT(Key(k)),OUT(v))
        if hr<0:raise OSError('SetValue: '+str(hr))

    def read(self,k):
        v=Value()
        if self.call(5,OUT(Key(k)),OUT(v))<0:return ''
        try:return C.wstring_at(v.ptr) if v.vt==31 and v.ptr else ''
        finally:ole.PropVariantClear(OUT(v))

    def release(self):
        self.call(2)


def set_shortcut(path):
    ole.CoInitialize(None)
    try:
        store=Properties(Path(path))
        try:
            store.set(5,APPID)
            if store.call(7)<0 or store.read(5)!=APPID:raise OSError('Shortcut identity not saved')
        finally:store.release()
    finally:ole.CoUninitialize()


def process(hwnd):
    n=W.DWORD()
    windowpid(hwnd,OUT(n))
    return n.value


def locate(exe,label):
    end=time.monotonic()+16
    while time.monotonic()<end:
        for suffix in ['', ' - Microsoft Edge', ' - Google Chrome']:
            hwnd=find('Chrome_WidgetWin_1',label+suffix)
            if not hwnd:continue
            pid=process(hwnd)
            proc=openproc(0x1000,False,pid)
            if not proc:continue
            try:
                path=C.create_unicode_buffer(2048); size=W.DWORD(len(path))
                if image(proc,0,path,OUT(size)) and os.path.samefile(path.value,exe):
                    return hwnd,pid
            finally:closehandle(proc)
        time.sleep(.13)
    return None,None


def icon_msg(hwnd,msg,kind,value=0):
    ret=C.c_size_t(0)
    return ret.value if send(hwnd,msg,kind,value,2,500,OUT(ret)) else None


def bind(exe,caption,diagnostic=False):
    state={'view':caption.split(' [')[0],'attached':False}
    def record():
        if diagnostic:
            (Path(tempfile.gettempdir())/'LiveCanvas-WindowCheck.json').write_text(json.dumps(state,ensure_ascii=False),encoding='utf8')
    hwnd,pid=locate(exe,caption)
    if not hwnd:record();return
    state['attached']=True
    ole.CoInitialize(None)
    icons=[]
    try:
        store=Properties(hwnd)
        try:
            pyw=Path(sys.executable).with_name('pythonw.exe')
            command=subprocess.list2cmdline([str(pyw),'-B','-X','utf8',str(ROOT/'desktop.py')])
            path=str(ICON)+',0'
            store.set(2,command)
            store.set(3,path)
            store.set(4,'LiveCanvas')
            store.set(5,APPID)
            state['shellIdentity']=store.read(5)==APPID
            state['shellIcon']=store.read(3)==path
            state['relaunch']=store.read(2)==command
            for metric in [49,11]:
                size=stock(metric)
                handle=load(None,str(ICON),1,size,size,16)
                if not handle:raise C.WinError(C.get_last_error())
                icons.append(handle)
            for delay in (0,.8,5):
                time.sleep(delay)
                if process(hwnd)!=pid:return
                for kind,icon in enumerate(icons):
                    if icon_msg(hwnd,0x7f,kind)!=icon:
                        icon_msg(hwnd,0x80,kind,icon)
                state['smallIcon'],state['largeIcon']=[icon_msg(hwnd,0x7f,k)==v for k,v in enumerate(icons)]
                state['afterSeconds']=delay
                state['shellIdentity']=store.read(5)==APPID
                state['shellIcon']=store.read(3)==path
                record()
        finally:store.release()
    except Exception as exc:
        state['error']=type(exc).__name__+': '+str(exc)[:120]
        record()
    finally:ole.CoUninitialize()
    if icons:
        while process(hwnd)==pid:time.sleep(3)
        for handle in icons:destroy(handle)


if __name__=='__main__' and len(sys.argv)==3 and sys.argv[1]=='--shortcut':
    set_shortcut(sys.argv[2])

