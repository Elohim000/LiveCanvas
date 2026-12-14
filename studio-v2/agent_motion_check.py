"""Offline, deterministic motion and missing-source checks on 8766."""
from playwright.sync_api import sync_playwright, expect
import time, math

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors, calls, reviews = [], [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/analysis/ready", lambda r: r.fulfill(json={"agent": "offline"}))

    def plan(route):
        request = route.request.post_data_json
        canvas = request["canvas"]
        if request.get("phase") == "review":
            reviews.append(time.monotonic())
            route.fulfill(json={"checks": [dict(id=c["id"], question="问题", answer="回答") for c in canvas["concepts"]], "elapsed": 0})
            return
        calls.append([n["title"] for n in canvas["nodes"]])
        if len(calls)>2:
            route.abort()
            return
        ids = ["C"+str(i+1) for i in range(6 if len(calls)==1 else 1)]
        actions = [dict(tool="create_concept", id=k, source="S1", evidence_id="E1",
                        title=f"概念{len(calls)}-{k}", body="测试内容") for k in ids]
        groups = ["G1","G2"] if len(ids)>1 else []
        for i,k in enumerate(groups):
            actions.append(dict(tool="group_nodes",id=k,label="主题"+k,nodes=ids[i*3:i*3+3]))
        actions.extend({"tool":"connect_nodes","from":"S1","to":k,"relation":"出处"} for k in ids)
        sources = ["S1","S2"] if len(groups) else []
        actions.extend(dict(tool="move_node",id=k,col=i//4,row=i%4) for i,k in enumerate(sources+ids+groups))
        route.fulfill(json={"model":"fixture","elapsed":0,"plan":{"summary":"动画测试","actions":actions}})

    page.route("**/agent/plan", plan)
    page.goto("http://127.0.0.1:8766/")
    page.click("[data-tool=ghost]")
    expect(page.locator(".ghost-status")).to_contain_text("导入后自动规划")
    page.click("#modal .close")
    page.evaluate("""()=>{
        window.framesSeen=[]
        const proto=CanvasRenderingContext2D.prototype
        const translate=proto.translate,clear=proto.clearRect
        proto.clearRect=function(...args){
          if(this.canvas.id==='fx')framesSeen.push([])
          return clear.apply(this,args)
        }
        proto.translate=function(x,y){
          if(this.canvas.id==='fx'&&y>0&&document.body.classList.contains('agent-playing')&&new Error().stack.includes('cloak'))
            framesSeen.at(-1).push([x,y])
          return translate.call(this,x,y)
        }
    }""")
    page.locator("#files").set_input_files([dict(name=n+".txt",mimeType="text/plain",buffer="原文材料".encode()) for n in ["甲","乙"]])
    page.locator("body.agent-playing").wait_for(state="attached",timeout=5000)
    t = time.monotonic()
    expect(page.locator("#agent-bubble")).to_contain_text("乙.txt",timeout=18000)
    expect(page.locator("#agent-controls")).to_be_hidden(timeout=16000)
    assert len(reviews)==2
    print("24 actions",round(reviews[0]-t,2),"s")
    assert calls==[["甲.txt","乙.txt"],["乙.txt"]], calls
    frames = page.evaluate("()=>framesSeen.filter(x=>x.length)")
    peak = max(map(len,frames))
    jumps=[math.dist(a[0],b[0]) for a,b in zip(frames,frames[1:])]
    print("frames",len(frames),"peak",peak,"largest step",round(max(jumps),1))
    assert max(jumps)<300, "Unexpected cursor jump"
    assert peak==3 and len(frames[-1])==1
    assert not errors, errors
    page.click("#report")
    expect(page.locator(".self-test")).to_have_count(7)
    browser.close()
