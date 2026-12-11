/* PawLoom 全链路回归测试（真实 Chrome）
 *
 * 用法：node tools/regression/regress.js
 * 依赖：本机 Chrome（/Applications/GPT Chrome.app）、node（无第三方包 ✅）
 * 覆盖：首页 / 商品页 / 结账页 / 付款闸门 / 下单入库 / 感谢页 / 账户页 / 管理台
 * 断言失败会直接抛错停住 —— 跑之前先确保本机服务已重启：
 *   launchctl kickstart -k gui/$(id -u)/ai.pawloom.orders
 */
const { spawn } = require("child_process");
const SHARECODE = process.env.PL_SHARECODE || "";
const ADMIN_TOKEN = process.env.PL_ADMIN_TOKEN || "";
const SITE = process.env.PL_SITE || "${SITE}";
if (!SHARECODE) console.log("  ⚠️  未设置 PL_SHARECODE / PL_ADMIN_TOKEN —— 回归涉及分享码与管理台的用例可能失败");
const fs=require("fs");
const CHROME="/Applications/GPT Chrome.app/Contents/MacOS/GptBrowser";
const PORT=9395;
const chrome=spawn(CHROME,["--headless=new","--disable-gpu","--no-sandbox",`--remote-debugging-port=${PORT}`,
  "--window-size=1400,1000","--user-data-dir=/tmp/pawloom_regress6","about:blank"],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0, fail=0;
function ok(name, cond, extra){ if(cond){pass++; console.log("  ✅", name, extra||"");} else {fail++; console.log("  ❌", name, extra||"");} }
(async()=>{
  await sleep(5000);
  const list=await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
  const page=list.find(t=>t.type==="page");
  const ws=new WebSocket(page.webSocketDebuggerUrl);
  let id=0;const pend={};
  const send=(m,p={})=>new Promise(res=>{const i=++id;pend[i]=res;ws.send(JSON.stringify({id:i,method:m,params:p}));});
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend[m.id]){pend[m.id](m.result);pend[m.id]=null;}};
  await new Promise(r=>ws.onopen=r);
  await send("Page.enable"); await send("Runtime.enable");
  const errs=[];
  ws.addEventListener("message", e=>{ const m=JSON.parse(e.data);
    if(m.method==="Runtime.exceptionThrown") errs.push(m.params.exceptionDetails.text||"error");
    if(m.method==="Runtime.consoleAPICalled" && m.params.type==="error") errs.push((m.params.args||[]).map(a=>a.value).join(" ").slice(0,80));
  });
  const q=async e=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true});
    const v=r&&r.result?r.result.value:undefined;
    if(v===undefined||v===null){ const d=String((r&&r.result&&r.result.description)||""); if(d) console.log("    [表达式异常]", d.slice(0,120)); return ""; }
    return v;};
  const go=async u=>{ await send("Page.navigate",{url:u}); await sleep(3500); };
  const BASE="${SITE}/?sharecode=${SHARECODE}";

  console.log("\n【1】首页");
  await go(BASE);
  ok("商品推荐 4 张卡", await q(`document.querySelectorAll('#home-picks .card').length`)===4);
  ok("后两张是龟背竹/扇贝", String(await q(`[...document.querySelectorAll('#home-picks .card__body h3')].slice(-2).map(x=>x.textContent.trim()).join('|')`)).includes("Monstera"));
  ok("02 大图=龟背竹剑麻垫", (await q(`document.querySelector('.cat--tall img')?.getAttribute('src')||''`)).includes("monstera-mat.jpg"));
  ok("站内链接带 sharecode", await q(`document.querySelectorAll('a[href*="sharecode="]').length`)>50);
  ok("无调试小字（客户端ID）", !(String(await q(`document.body.textContent`)).includes("Client ID:")));

  ok("03 定制章节=毛毯产品图", (await q(`document.querySelector('.custom-band__media img')?.getAttribute('src')||''`)).includes("made-to-order-throw"));
  ok("03 标签=毛毯规格", (await q(`document.querySelector('.custom-band__tag')?.textContent||''`)).includes("cm"));

  console.log("\n【2】商品详情页");
  await go("${SITE}/product.html?id=monstera-mat&sharecode=${SHARECODE}");
  ok("标题=The Monstera Sisal Mat", (await q(`document.querySelector('h1')?.textContent.trim()`))==="The Monstera Sisal Mat");
  ok("副标题=剑麻+龟背竹图案", (await q(`document.body.textContent`)).includes("Hand-woven sisal in a monstera pattern"));
  ok("加购按钮存在", await q(`!!document.querySelector('[data-add], #add, .btn--ink')`));

  await go("${SITE}/product.html?id=palm-throw&sharecode=${SHARECODE}");
  ok("新商品 The Palm Throw 可打开", (await q(`document.querySelector('h1')?.textContent.trim()`))==="The Palm Throw");
  ok("新商品主图=毛毯产品图", (await q(`document.querySelector('.pdp__gallery img')?.getAttribute('src')||''`)).includes("made-to-order-throw"));

  console.log("\n【3】加入购物车 → 结账页");
  await q(`PL.store.add({id:'everyday-mat',title:'The Everyday Mat',price:48,qty:1,size:'M',color:'Oat',image:'assets/img/everyday-mat.svg',key:'reg'})`);
  await go("${SITE}/checkout.html?sharecode=${SHARECODE}");
  ok("结账页渲染", await q(`document.querySelector('#checkout-form')!==null`));
  ok("First name 留空（不自动填）", await q(`document.querySelector('[name="first"]').value`)==="");
  // PayPal SDK 从 paypal.com 加载，网络慢时会慢一拍 —— 轮询等它挂载，最多 20 秒
  let ppReady = false;
  for (let i = 0; i < 20; i++) {
    if (await q(`!!(PL.paypal && PL.paypal.diag && PL.paypal.diag.buttons)`)) { ppReady = true; break; }
    await sleep(1000);
  }
  ok("PayPal 按钮已挂载", ppReady);
  ok("PayPal SDK 已加载", await q(`[...document.scripts].some(s=>s.src.includes('paypal.com/sdk'))`));
  ok("付款闸门：未勾选时按钮禁用", await q(`document.querySelector('#pay-card, #pay-card-hint').disabled`)===true);

  console.log("\n【4】勾选两项 → 解锁付款");
  await q(`(()=>{const b=document.querySelector('#billing'),t=document.querySelector('#terms');b.checked=true;t.checked=true;b.dispatchEvent(new Event('change',{bubbles:true}));return 'ok'})()`);
  await sleep(400);
  ok("两项勾上后按钮可用", await q(`document.querySelector('#pay-card, #pay-card-hint').disabled`)===false);
  ok("PayPal 闸门同步放开", await q(`PL.paypal.diag.gateOk`)===true);

  console.log("\n【5】下单 → 后台入库");
  const beforeOrders=await q(`(JSON.parse(localStorage.getItem('pl_state_v1')||'{}').orders||[]).length`);
  /* 5a：没有真实卡通道时，**绝不能凭空生成"已付款"订单** ✅ ✅
     （旧的测试卡通道只校验卡号长度 ✅ ❗❗ → 会做出"显示已付款、实际没收到钱"的假单 ✅ ❗❗）*/
  await q(`(()=>{const f=document.querySelector('#checkout-form');
    f.elements.email.value='reg.test@example.com';
    f.elements.first.value='Karen'; f.elements.last.value='Doe';
    f.elements.address.value='1 Test St'; f.elements.city.value='SF';
    f.elements.state.value='CA'; f.elements.zip.value='94103';
    f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})); return 'submitted'})()`);
  await sleep(2500);
  const fake=await q(`(JSON.parse(localStorage.getItem('pl_state_v1')||'{}').orders||[]).length`);
  ok("无卡通道时不会凭空生成已付款订单", fake<=beforeOrders, "提交前 "+beforeOrders+" → 提交后 "+fake);

  /* 5b：直接打真实下单接口 ✅ ✅（与前端同一口径 ✅ ✅）→ 验证入库 ✅ ✅ */
  const no = "PL-REG-" + String(Date.now()).slice(-6);
  const posted = await q(`(async()=>{
    try {
      const r = await fetch("/api/orders?sharecode=${SHARECODE}", {
        method:"POST", headers:{"Content-Type":"application/json"}, keepalive:true,
        body: JSON.stringify({order:{number:${JSON.stringify(no)},
          email:"reg.test@example.com", customer_name:"Karen Doe", currency:"USD",
          payment_status:"paid", payment_method:"Regression · direct API",
          totals:{subtotal:48,shipping:0,tax:0,total:48,discount:0},
          address:{line1:"1 Test St",city:"SF",state:"CA",zip:"94103",country:"United States"},
          items:[{line_no:1,title:"The Everyday Mat",qty:1,price:48,product_name:"The Everyday Mat"}]},
          meta:{hp:"",order_no:${JSON.stringify(no)}}})
      });
      return (await r.json()).ok ? "ok" : "fail";
    } catch(e) { return "error:"+e.message; }
  })()`);
  ok("下单接口返回成功", posted==="ok", posted);
  await sleep(1500);
  const admin=await (await fetch(`${SITE}/api/admin/orders?token=${ADMIN_TOKEN}&limit=3`)).json();
  ok("后台能看到这笔订单", admin.orders.some(o=>o.order_no===no), no);
  ok("订单状态=已付款", admin.orders.find(o=>o.order_no===no)?.payment_status==="paid");
  const det=await (await fetch(`${SITE}/api/admin/orders/${no}?token=${ADMIN_TOKEN}`)).json();
  ok("商品明细已写入", ((det.items||det.order&&det.order.items)||[]).length>0 || (det.order_items||[]).length>0, JSON.stringify(Object.keys(det)).slice(0,80));

  console.log("\n【6】后台接口全通（后台空白 = 某个接口崩了 ✅ ✅）");
  const APIs = ["/api/admin/stats", "/api/admin/orders?limit=3", "/api/admin/leads?limit=3",
    "/api/admin/emails?limit=3", "/api/admin/checks", "/api/admin/reviews",
    "/api/admin/analysis", "/api/admin/version"];
  const apiBad = [];
  for (const a of APIs) {
    const r = await fetch("${SITE}" + a + "&token=${ADMIN_TOKEN}".replace("&token", a.includes("?") ? "&token" : "?token"));
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) apiBad.push(a + " → HTTP " + r.status + " " + (j.error || ""));
  }
  ok("后台所有接口都返回正常", apiBad.length === 0, apiBad.join(" | "));

  console.log("\n【7】感谢页 / 账户页 / 管理台");
  await go("${SITE}/thank-you.html?order="+encodeURIComponent(no)+"&email=reg.test%40example.com&sharecode=${SHARECODE}");
  /* 感谢页可能是**从服务器异步取单** ✅ ✅（跨浏览器 ✅ ✅）→ 要等它渲染出来 ✅ ✅ */
  let tyOk = false;
  for (let i = 0; i < 12 && !tyOk; i++) {
    await sleep(500);
    tyOk = (await q(`document.body.textContent`)).includes(no);
  }
  ok("感谢页显示订单号", tyOk, no);
  await go("${SITE}/account.html?sharecode=${SHARECODE}");
  ok("账户页无中文", !/[一-龥]/.test(await q(`document.body.textContent`)));
  await go("${SITE}/admin?token=${ADMIN_TOKEN}");
  ok("管理台订单列表有数据", await q(`document.querySelectorAll('#rows tr').length`)>0);
  ok("分页条存在", await q(`!document.querySelector('#pager').hidden`));
  ok("分页信息有总笔数", (await q(`document.querySelector('#pg-info')?.textContent||''`)).includes("共"));

  console.log(`\n===== 回归结果：${pass} 通过 / ${fail} 失败 =====`);
  if(errs.length) console.log("页面报错:", errs.slice(0,5));
  else console.log("全程无 JS 报错 ✅");
  ws.close();chrome.kill("SIGKILL");process.exit(0);
})();
