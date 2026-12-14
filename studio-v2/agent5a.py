"""Explicit one-shot text requests. No project access and no model fallback."""
import json
import os
from pathlib import Path
from time import monotonic
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener
from analysis_data import NoRedirect, Problem

URL = "https://maas-api.cn-huabei-1.xf-yun.com/v2/chat/completions"
MODEL = "spark-x2.6-4b"


def client_key():
    try:
        import win32crypt
        path = Path(os.environ["LOCALAPPDATA"]) / "LiveCanvas" / "maas.dpapi"
        key = win32crypt.CryptUnprotectData(path.read_bytes(), None, None, None, 1)[1].decode()
        if key.startswith("ak-"):
            return key
    except (ImportError, OSError, KeyError, ValueError):
        pass
    raise Problem("maas_config", "请为当前 Windows 用户配置星辰 MaaS 密钥。", 503)


def models():
    client_key()
    return {"models":[MODEL], "default":MODEL}


def ask(data):
    goal = data.get("goal")
    if not isinstance(goal, str) or not 1 <= len(goal.strip()) <= 2000:
        raise Problem("goal", "请输入 1 到 2000 个字符。", 400)
    model = data.get("model", MODEL)
    if model != MODEL:
        raise Problem("model","仅支持 spark-x2.6-4b。",400)
    return complete("你是 LiveCanvas 学习助手。仅根据本次输入回答，简明准确。你没有画板读写权限，不要声称已操作画板。",goal.strip())


def complete(system, prompt, *, plan=False):
    model = MODEL
    body = {"model": model, "stream": False, "messages": [
        {"role": "system", "content": system},
        {"role": "user", "content": prompt}]}
    if plan:
        body.update(reasoning_effort="none", max_tokens=4096)
    request = Request(URL, data=json.dumps(body, ensure_ascii=False).encode(),
                      headers={"Content-Type":"application/json","Authorization":"Bearer "+client_key()})
    start = monotonic()
    try:
        with build_opener(NoRedirect()).open(request, timeout=150) as response:
            result = json.loads(response.read(2*1024*1024))
        choice = result["choices"][0]
        if choice.get("finish_reason") == "length":
            raise Problem("maas_length","模型回答达到长度上限，请缩小规划范围。",502)
        answer = choice["message"]["content"]
        if not isinstance(answer, str) or not answer.strip():
            raise ValueError()
        return {"answer": answer.strip(), "requested": model, "model": result.get("model") or "",
                "elapsed": round(monotonic()-start, 2)}
    except HTTPError as exc:
        try:
            err = json.loads(exc.read(16384)).get("error", {})
            number = str(err.get("code",""))
        except (ValueError, AttributeError):
            number = ""
        msg = {400:"请检查模型 ID 和输入",401:"请检查 API 密钥",403:"请检查模型权限、订单和额度",
               429:"请求过多或额度不足",404:"请检查模型和接口路径"}.get(exc.code, "请检查星辰 MaaS 服务状态")
        suffix = " / "+number if number.isdigit() and len(number)<10 else ""
        raise Problem("maas_http", f"星辰 MaaS 返回 {exc.code}{suffix}，{msg}。") from None
    except (OSError, URLError) as exc:
        if isinstance(exc, TimeoutError) or isinstance(getattr(exc, "reason", None), TimeoutError):
            raise Problem("maas_timeout","等待星辰 MaaS 响应超过时限。",504) from None
        raise Problem("maas_network","连接星辰 MaaS 时发生网络错误。") from None
    except (ValueError, KeyError, TypeError, IndexError, RecursionError):
        raise Problem("maas_format","星辰 MaaS 未返回有效的文本回答。") from None
