"""Offline browser regression for the two views of one planning task."""
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1280, "height": 720})
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/analysis/ready", lambda r: r.fulfill(json={"agent": "offline"}))
    pending = []
    page.route("**/agent/plan", lambda route: pending.append(route))
    page.goto("http://127.0.0.1:8766/")
    page.click("[data-tool=ghost]")
    expect(page.locator(".ghost-status")).to_contain_text("导入后自动规划")
    page.click("#modal .close")
    bubble = page.locator("#agent-bubble")
    controls = page.locator("#agent-controls")

    def send(payload):
        for _ in range(50):
            if pending:
                break
            page.wait_for_timeout(50)
        pending.pop(0).fulfill(json={"model": "fixture", "elapsed": 0, **payload})

    for i in range(2):
        name = f"系统{i}"
        page.evaluate("""name => {
            const dataTransfer = new DataTransfer()
            dataTransfer.items.add(new File(['增益为二时，输出幅度加倍。'], name+'.txt', {type:'text/plain'}))
            window.dispatchEvent(new DragEvent('drop', {dataTransfer, clientX:450, clientY:330}))
        }""", name)
        expect(bubble).to_contain_text(name)
        expect(page.locator("#space")).to_be_visible()
        page.click("#flat")
        page.click("#galaxy")
        send({"plan": {"summary": "增益", "actions": [
            dict(tool="create_concept", id="C1", source="S1", evidence_id="E1", title="增益"+str(i), body="输出加倍"),
            dict(tool="connect_nodes", **{"from": "S1"}, to="C1", relation="推导出")
        ]}})
        expect(bubble).to_contain_text("输出加倍")
        expect(page.locator("#space")).to_be_visible()
        page.wait_for_function("()=>document.querySelector('#agent-bubble').textContent.includes('推导出')")
        page.click("#flat")
        page.keyboard.press("Space")
        expect(controls).to_contain_text("继续")
        page.click("#galaxy")
        expect(controls).to_contain_text("继续")
        page.keyboard.press("Space")
        expect(bubble).to_contain_text("复核")
        page.click("#flat")
        if not i:
            page.keyboard.press("Escape")
        send({"checks": [dict(id="C1", question="增益？", answer="二")]})
        expect(controls).to_be_hidden()
        expect(bubble).to_be_hidden()
        expect(page.locator("#board")).to_be_visible()
        expect(page.locator(".card")).to_have_count(3 if i else 1)
        page.click("#galaxy")
    for view in ["#flat", "#galaxy"]:
        page.click(view)
        page.click("#records")
        expect(page.locator("#modal")).to_contain_text("fixture")
        expect(page.locator("#modal")).to_contain_text("复核 1 项")
        page.click("#modal .close")
        page.click("[data-tool=ghost]")
        expect(page.locator("#modal")).not_to_contain_text("添加笔记")
        expect(page.locator("#modal")).not_to_contain_text("历史示例")
        expect(page.locator("#modal")).not_to_contain_text("JSON")
        page.click("#modal .close")
        if view == "#flat":
            expect(page.locator("[data-tool=pen],[data-tool=box]")).to_have_count(0)
            expect(page.locator("[data-tool=lasso]")).to_have_count(1)
    page.click("#report")
    expect(page.locator(".self-test")).to_be_hidden()
    page.get_by_text("开始自测 →",exact=True).click()
    expect(page.locator(".self-test")).to_be_visible()
    expect(page.locator(".review-answer")).to_be_hidden()
    page.get_by_text("核对答案与依据 →",exact=True).click()
    expect(page.locator(".review-answer")).to_be_visible()
    expect(page.locator(".self-test")).to_be_hidden()
    with page.expect_download() as result:
        page.click("#export")
        page.get_by_text("Markdown 文档",exact=True).click()
    doc=result.value.path().read_text("utf8")
    assert doc.index("## 知识点") < doc.index("## AI 自测") < doc.index("## 参考答案与依据") < doc.index("## 资料出处")
    assert not errors, errors
    browser.close()
    print("PASS waiting, wiring, pause, review, cancel, late response and commit")
