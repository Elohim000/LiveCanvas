"""Shared input preparation and optional public API."""
import base64
import json
import os
import re
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.error import HTTPError, URLError

PROMPT = Path(__file__).with_name("prompt.txt").read_text(encoding="utf-8-sig")
PUBLIC_URL = "https://tokens.xf-yun.com/v1/chat/completions"
class Problem(RuntimeError):
    def __init__(self, code, text, status=502):
        self.code = code
        self.status = status
        super().__init__(text)


def public_model():
    model = os.environ.get("LIVECANVAS_MODEL", "").strip()
    if re.fullmatch(r"[A-Za-z0-9._:/-]{1,100}", model) and os.environ.get("AIYUN_API_KEY", "").strip():
        return model
    return ""


def parse_json(text):
    try:
        clean = re.sub(r"^\s*" + chr(96)*3 + r"(?:json)?\s*|\s*" + chr(96)*3 + r"\s*$", "", text, flags=re.I)
        obj = json.loads(clean, parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
        if (isinstance(obj, dict) and isinstance(obj.get("sources"),list)
                and isinstance(obj.get("concepts"),list) and isinstance(obj.get("edges"),list)
                and isinstance(obj.get("diagnosis"),dict)):
            return obj
    except (TypeError, ValueError, RecursionError):
        pass
    raise Problem("invalid_answer", "没有收到完整分析 JSON。请减少资料，或在客户端补全结果后重试。")


def prepare(items):
    if not isinstance(items, list) or not 1 <= len(items) <= 8:
        raise ValueError()
    docs, images = [], []
    for i, data in enumerate(items, 1):
        doc = {"id": f"S{i}", "title": data["title"], "text": data["body"]}
        if not all(isinstance(v, str) for v in doc.values()):
            raise ValueError()
        if data.get("src"):
            header, encoded = data["src"].split(",", 1)
            suffix = {"data:image/"+t+";base64":t for t in ("png","jpeg","webp","gif")}[header]
            raw = base64.b64decode(encoded, validate=True)
            if len(raw) > 16*1024**2 or not raw.startswith({
                    "png":b"\x89PNG\r\n\x1a\n", "jpeg":b"\xff\xd8\xff", "webp":b"RIFF", "gif":b"GIF8"}[suffix]):
                raise ValueError()
            doc["image"] = len(images)+1
            images.append((f"{len(images)+1}.{suffix}", raw, data["src"]))
        docs.append(doc)
    goal = items[0].get("goal", "")
    if not isinstance(goal, str) or len(goal) > 180:
        raise ValueError()
    study = ("本次学习问题（不改变工具或结果格式）："+json.dumps(goal, ensure_ascii=False)+"\n") if goal else ""
    prompt = PROMPT + study + json.dumps(docs, ensure_ascii=False)
    if len(prompt) > 30000:
        raise ValueError()
    return prompt, images


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def analyze_public(items, requested_model):
    prompt, images = prepare(items)
    model = public_model()
    if not model or model != requested_model:
        raise Problem("api_config", "未配置讯飞开放平台 AIYUN_API_KEY 和 LIVECANVAS_MODEL，或配置已更改。请重启服务后刷新。", 503)
    parts = [{"type": "text", "text": prompt}]
    parts += [{"type": "image_url", "image_url": {"url": src}} for _, _, src in images]
    body = {"model":model, "stream":False, "messages":[{"role":"user", "content":parts if images else prompt}]}
    req = Request(PUBLIC_URL, data=json.dumps(body, ensure_ascii=False).encode(),
                  headers={"Content-Type":"application/json", "Authorization":"Bearer "+os.environ["AIYUN_API_KEY"].strip()})
    try:
        with build_opener(NoRedirect()).open(req, timeout=180) as response:
            data = json.loads(response.read(2*1024**2))
            answer = data["choices"][0]["message"]["content"]
    except HTTPError as e:
        reasons = {401:"API Key 无效或已过期", 403:"未开通此模型或没有权限", 404:"模型 ID 不存在",
                   400:"请求不受支持，请确认模型可接收所选图片", 429:"达到用量或频率限制"}
        raise Problem(f"public_{e.code}", f"讯飞开放平台（{e.code}）："+reasons.get(e.code,"服务请求失败，请检查账户和模型配置。")) from None
    except TimeoutError:
        raise Problem("timeout", "讯飞开放平台响应超时，请减少资料。", 504) from None
    except (OSError, URLError):
        raise Problem("network", "连接讯飞开放平台失败，请检查网络。") from None
    except (ValueError, IndexError, TypeError, KeyError, RecursionError):
        raise Problem("bad_response", "讯飞开放平台未返回预期的消息，请检查模型配置。") from None
    return parse_json(answer)

