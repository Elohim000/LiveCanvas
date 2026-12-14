"""Open the same local origin in the default Chromium profile's app window."""
from pathlib import Path
import argparse, os, subprocess, sys, time, urllib.request, webbrowser

HERE = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8766/"
OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def ready():
    try:
        with OPENER.open(URL, timeout=1) as res:
            if res.url != URL or res.headers.get('X-LiveCanvas') != 'studio-v2':
                raise RuntimeError('8766 已被其他应用占用，没有打开网页。')
            if res.headers.get('X-LiveCanvas-Analysis') != '6':
                raise RuntimeError('检测到旧服务。请先保存工作，关闭旧服务后再打开。')
            return True
    except OSError:
        return False


def ensure_service():
    if ready():
        return 'reused'
    py = HERE/".mcp-env"/"Scripts"/"python.exe"
    if not py.exists():
        py = Path(sys.executable).with_name("python.exe")
    if not py.exists():
        py = Path(sys.executable)
    proc = subprocess.Popen([str(py),'-B','-X','utf8',str(HERE/'studio.py'),'--serve'],
          cwd=HERE, creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0),
          stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    for _ in range(60):
        time.sleep(.15)
        if ready():
            return 'started'
        if proc.poll() is not None:
            break
    raise RuntimeError('无法启动本机服务。请检查 8766 端口和 Python 安装。')


def browser():
    default = ''
    if os.name == 'nt':
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER,
                    r'Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice') as k:
                default = winreg.QueryValueEx(k,'ProgId')[0].lower()
        except OSError:
            pass
    candidates = [r'Microsoft\Edge\Application\msedge.exe',r'Google\Chrome\Application\chrome.exe']
    if 'chrome' in default:
        candidates.reverse()
    for rel in candidates:
        for root in ('ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'):
            if os.environ.get(root):
                f = Path(os.environ[root]) / rel
                if f.is_file():
                    return f


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser',action='store_true')
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--review',action='store_true')
    parser.add_argument('--verify-icon',action='store_true')
    args = parser.parse_args()
    exe = browser()
    if args.check:
        print('ready:',ready(), 'browser:',exe.name if exe else 'fallback')
        return
    ensure_service()
    if exe and not args.browser:
        try:
            import secrets
            mark=secrets.token_hex(8)
            url=URL+'#lc='+mark+('&view=review' if args.review else '')
            subprocess.Popen([str(exe), '--app='+url, '--window-size=1440,900'],cwd=HERE)
        except OSError:
            pass
        else:
            if os.name=='nt':
                from window_icon import bind
                caption='三图核对报告' if args.review else '幽灵画板'
                bind(exe,caption+' · LiveCanvas ['+mark+']',args.verify_icon)
            return
    if not webbrowser.open(URL+('#review' if args.review else '')):
        raise RuntimeError('请用浏览器访问 '+URL)


if __name__ == '__main__':
    try:
        main()
    except Exception as exc:
        if sys.stderr is None and os.name == 'nt':
            import ctypes
            ctypes.windll.user32.MessageBoxW(None,str(exc),'LiveCanvas',16)
        else:
            print(exc,file=sys.stderr)
        sys.exit(1)

