import assert from "node:assert/strict";
import fs from "node:fs";
import {createRequire} from "node:module";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.CG_PLAYWRIGHT||"playwright");
const browser=await chromium.launch({headless:true,channel:"msedge"});
try {
  const page=await browser.newPage();
  await page.route("https://extension.test/**",route=>{
    const path=new URL(route.request().url()).pathname.slice(1);
    if(!["dashboard.html","dashboard.css","dashboard.js","lib/scan-statistics.js","lib/test-cases.js","lib/dashboard-metrics.js","lib/risk-rules.js","lib/research-protocol.js"].includes(path))return route.abort();
    route.fulfill({body:fs.readFileSync(new URL(`../${path}`,import.meta.url)),contentType:path.endsWith(".js")?"text/javascript":path.endsWith(".css")?"text/css":"text/html"});
  });
  await page.addInitScript(()=>{
    const result={score:5,tier:"low"};
    globalThis.stored={scanLogs:[{id:"a1",attemptId:"a1",scenarioId:"a",createdAt:"2026-11-05T00:00:00Z",totalLatencyMs:100,page:{title:"Engineer",domain:"example.com"},baselines:{textOnly:result,metadataOnly:result,multiSignal:result},escalation:{status:"not-required"}}],extractionFailures:[{id:"b1",attemptId:"b1",scenarioId:"b",createdAt:"2026-11-05T00:00:01Z",totalLatencyMs:800,failureCode:"INJECTION_FAILED"}]};
    globalThis.chrome={storage:{onChanged:{addListener(listener){globalThis.storageChanged=listener;}},local:{async get(){return structuredClone(globalThis.stored)},async set(value){Object.assign(globalThis.stored,value)}}},downloads:{download(options){fetch(options.url).then(r=>r.text()).then(text=>{globalThis.downloaded=text;});}}};
  });
  await page.goto("https://extension.test/dashboard.html");
  await page.waitForFunction(()=>document.getElementById("scanSummary").textContent.includes("50.0%"));
  // HTML patterns use Unicode Sets (v), which requires escaping literal hyphens.
  const patternsValid = await page.evaluate(() => {
    for (const input of document.querySelectorAll("input[pattern]")) {
      const pattern = new RegExp(`^(?:${input.pattern})$`, "v");
      const valid = input.id === "testId" ? "CG_001-A" : "researcher_1.rubric-v1";
      if (!pattern.test(valid) || pattern.test("invalid id!") || pattern.test("a".repeat(81))) return false;
      input.value = valid;
      if (input.validity.patternMismatch) return false;
      input.value = "invalid id!";
      if (!input.validity.patternMismatch) return false;
      input.value = "";
    }
    return true;
  });
  assert.ok(patternsValid, "All HTML patterns compile in v mode and enforce ID rules");
  assert.equal(await page.locator('nav [data-page-link="protocol"]').count(), 0);
  assert.equal(await page.locator("#cases").isVisible(), false);
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({width, height:1000});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `No page overflow at ${width}px`);
  }
  await page.locator("#scanSummary summary").click();
  const text=await page.locator("#scanSummary").innerText();
  assert.ok(text.includes("1 successful")&&text.includes("1 failed"));
  assert.ok(text.includes("100.0 ms")&&text.includes("800.0 ms"));
  assert.equal(await page.locator("#connection").count(), 0);
  assert.equal(await page.locator("#saveSettings").count(), 0);
  assert.equal(await page.locator("#metricsSplit").inputValue(), "test");
  assert.ok((await page.locator("#summary").innerText()).includes("0 matched / 0 total"));
  await page.evaluate(() => {
    stored.scanLogs[0].split = "development";
    stored.extractionFailures[0].split = "validation";
    storageChanged({scanLogs: {}, extractionFailures: {}}, "local");
  });
  await page.selectOption("#metricsSplit", "development");
  await page.waitForFunction(() => document.getElementById("summary").textContent.includes("0 matched / 1 total"));
  await page.selectOption("#metricsSplit", "validation");
  assert.ok((await page.locator("#summary").innerText()).includes("0 matched / 1 total"));
  await page.selectOption("#metricsSplit", "test");
  assert.ok((await page.locator("#summary").innerText()).includes("0 matched / 0 total"));
  assert.ok((await page.locator("#records .selected-score").innerText()).includes("5 · Low ✓"));
  page.on("dialog",dialog=>dialog.accept());
  await page.click('nav [data-page-link="history"]');
  await page.click("#clear");
  await page.waitForFunction(()=>document.getElementById("scanSummary").textContent.includes("0 distinct page cases"));
  assert.deepEqual(await page.evaluate(()=>stored.extractionFailures),[]);
  await page.click('nav [data-page-link="cases"]');
  await page.fill("#researchAnnotator","researcher-1");await page.fill("#researchRubric","single-rubric-v1");await page.click("#saveResearch");
  await page.waitForFunction(()=>stored.analysisContract?.annotatorId === "researcher-1");
  await page.click('nav [data-page-link="cases"]');
  await page.fill("#testId","CG-001");await page.fill("#testUrl","https://example.com/job?jk=1");
  await page.selectOption("#testLabel","low");await page.click("#caseForm button");
  await page.waitForFunction(()=>document.getElementById("caseStatus").textContent.includes("Saved CG-001"));
  await page.evaluate(()=>{
    const result={score:5,tier:"low"};
    stored.scanLogs=[{id:"scan1",scenarioId:"CG-001",startedAt:new Date().toISOString(),createdAt:new Date().toISOString(),page:{title:"Engineer"},baselines:{textOnly:result,metadataOnly:result,multiSignal:result},groundTruth:null,escalation:{status:"not-required"}}];
  });
  await page.click("#caseForm button");await page.waitForFunction(()=>document.getElementById("records").textContent.includes("CG-001"));
  await page.click('nav [data-page-link="history"]');
  await page.click("#exportJson");await page.waitForFunction(()=>globalThis.downloaded);
  const exported=await page.evaluate(()=>JSON.parse(downloaded));
  assert.equal(exported.records[0].groundTruth,"low");
  assert.equal(exported.records[0].reference.recordedBeforePrediction,true);
  assert.equal(exported.records[0].annotatorId,"researcher-1");
  assert.equal(exported.records[0].annotationProtocolVersion,"single-rubric-v1");
  assert.equal(exported.analysisContract.annotationMode,"single");
  assert.equal(exported.analysisContract.sealedBeforeHeldOut,false);
  assert.ok(exported.records[0].baselines.textOnly && exported.records[0].baselines.metadataOnly && exported.records[0].baselines.multiSignal);
  assert.equal(await page.evaluate(()=>stored.scanLogs[0].groundTruth),null);
  await page.evaluate(()=>{globalThis.downloaded=null;});await page.click("#exportCsv");
  await page.waitForFunction(()=>typeof globalThis.downloaded==="string"&&downloaded.startsWith("id,"));
  const csv=await page.evaluate(()=>downloaded);
  assert.ok(csv.split("\n")[0].includes("annotator_id,annotation_protocol_version,reference_labelled_at,reference_before_prediction"));
  assert.ok(csv.includes("researcher-1,single-rubric-v1"));
  await page.click('nav [data-page-link="cases"]');
  await page.click('[data-edit-case="CG-001"]');
  assert.equal(await page.locator("#testId").getAttribute("readonly"), "");
  assert.equal(await page.locator("#testLabel").evaluate(input=>input===document.activeElement), true);
  await page.click("#newCase");
  assert.equal(await page.locator("#testId").inputValue(), "");
  assert.equal(await page.locator("#testId").getAttribute("readonly"), null);
  await page.evaluate(()=>{
    stored.scanLogs[0].groundTruth=stored.testCases[0].groundTruth==="low"?"elevated":"low";
    storageChanged({scanLogs:{newValue:stored.scanLogs}},"local");
  });
  await page.waitForFunction(()=>document.getElementById("researchReadiness").textContent.includes("Human answer conflict"));
  assert.equal(await page.locator("#exportJson").isDisabled(), true);
  await page.click('[data-edit-case="CG-001"]');
  await page.fill("#testUrl","https://example.com/updated-job");
  await page.fill("#testRationale","Updated reason after reopening the dashboard.");
  await page.click('#caseForm button[type="submit"]');
  await page.waitForFunction(()=>document.getElementById("caseStatus").textContent.includes("Saved CG-001"));
  assert.equal(await page.evaluate(()=>stored.testCases[0].rationale),"Updated reason after reopening the dashboard.");
  assert.equal(await page.evaluate(()=>stored.testCases[0].url),"https://example.com/updated-job");
  await page.evaluate(() => {
    stored.lastScan = { scenarioId:"CG-001" };
    stored.extractionFailures = [{scenarioId:"CG-001", id:"failed"}, {scenarioId:"other", id:"retained"}];
    stored.scanLogs.push({...stored.scanLogs[0], id:"other", scenarioId:"other"});
  });
  await page.click('[data-delete-case="CG-001"]');
  await page.waitForFunction(() => document.getElementById("caseStatus").textContent.includes("Deleted CG-001"));
  assert.equal(await page.evaluate(() => stored.testCases.length), 0);
  assert.deepEqual(await page.evaluate(() => stored.scanLogs.map(r=>r.scenarioId)), ["other"]);
  assert.deepEqual(await page.evaluate(() => stored.extractionFailures.map(r=>r.scenarioId)), ["other"]);
  assert.equal(await page.evaluate(() => stored.lastScan), null);
  await page.evaluate(()=>{
    const result={score:5,tier:"low"};
    const row=id=>({id,scenarioId:"kept-case",createdAt:new Date().toISOString(),page:{title:"Engineer"},baselines:{textOnly:result,metadataOnly:result,multiSignal:result},escalation:{status:"not-required"}});
    stored.scanLogs=[row("delete-one"),row("keep-two")];stored.lastScan=structuredClone(stored.scanLogs[0]);
    stored.testCases=[{scenarioId:"kept-case",url:"https://example.com/job",groundTruth:null,firstPredictionAt:"2026-11-01T00:00:00Z"}];
    stored.rq1HeldOutAccessAt="2026-11-01T00:00:00Z";
  });
  await page.click('nav [data-page-link="history"]');
  await page.click("#exportJson");
  await page.waitForSelector('[data-delete-scan="delete-one"]');
  page.removeAllListeners("dialog");page.once("dialog",dialog=>dialog.dismiss());
  await page.click('[data-delete-scan="delete-one"]');
  assert.equal(await page.evaluate(()=>stored.scanLogs.length),2);
  page.on("dialog",dialog=>dialog.accept());
  const beforeDelete=await page.evaluate(()=>({cases:stored.testCases,failures:stored.extractionFailures,access:stored.rq1HeldOutAccessAt}));
  await page.click('[data-delete-scan="delete-one"]');
  await page.waitForFunction(()=>document.getElementById("historyStatus").textContent.startsWith("Scan record deleted"));
  assert.deepEqual(await page.evaluate(()=>stored.scanLogs.map(r=>r.id)),["keep-two"]);
  assert.equal(await page.evaluate(()=>stored.lastScan),null);
  assert.deepEqual(await page.evaluate(()=>({cases:stored.testCases,failures:stored.extractionFailures,access:stored.rq1HeldOutAccessAt})),beforeDelete);
  await page.click('[data-delete-scan="keep-two"]');
  await page.waitForFunction(()=>stored.scanLogs.length===0);
  assert.ok(await page.locator("#records").textContent().then(text=>text.includes("No scans recorded")));
  assert.equal(await page.locator('#historyTableControls [data-page="next"]').isDisabled(),true);
  for (const id of ["overview", "cases", "history"]) {
    const link = page.locator(`nav [data-page-link="${id}"]`);
    await link.click();
    assert.equal(await link.getAttribute("aria-current"), "page");
    assert.equal(await page.locator("main > :visible").count(), 1);
    assert.equal(await page.locator(`#${id}`).isVisible(), true);
  }
  await page.goBack();
  assert.equal(await page.locator("#cases").isVisible(), true);
  await page.reload();
  assert.equal(await page.locator("#cases").isVisible(), true);
  console.log("dashboard statistics, row deletion and page navigation passed");
}finally{await browser.close();}
