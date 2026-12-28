// Layout harness: mounts the real frontend with a fixed host and fixture data, and exposes render() and
// measure() to tests/layout.test.mjs as window.xsecLayout. Not shipped with the plugin.
import { activate } from "/frontend/index.js";

const CONTEXT = { tool: { kind: "project-outcomes" }, workspace: { mode: "edit", canAddComposerReference: true, binding: {} } };
const OUTCOMES = [
  { outcome_id: "out_1", kind: "finding", title: "管理后台的用户列表接口缺少角色校验", severity: "high", status: "open", summary: "普通账号可以读取全部用户的邮箱与手机号。", entity_id: "fd_1", updated_at: 1765000000 },
  { outcome_id: "out_2", kind: "evidence", title: "登录接口响应头泄露框架版本", severity: "low", summary: "X-Powered-By: Express/4.18.2", entity_id: "ev_1", updated_at: 1764900000 },
  { outcome_id: "out_3", kind: "report", title: "2026 年第四季度外部渗透测试报告（终稿，含全部附录与复现材料，标题刻意很长以检查截断与布局）", severity: "info", summary: "42 页，覆盖六个子系统。", entity_id: "rp_1", updated_at: 1764800000 },
];
const LIST = { items: OUTCOMES, total: 3, counts: { finding: 1, evidence: 1, report: 1 }, next_offset: null };
const DETAIL = {
  outcome_id: "out_1",
  kind: "finding",
  title: OUTCOMES[0].title,
  severity: "high",
  status: "open",
  source_label: "POST https://etzl.fdekyy.com.cn/api/config/module",
  summary: OUTCOMES[0].summary,
  updated_at: 1765000000,
  details: {
    description: "/api/v1/admin/users 只校验了登录状态，没有校验管理员角色。",
    impact: "普通用户可以枚举全部账号的邮箱与手机号。",
    endpoint: "POST https://etzl.fdekyy.com.cn/api/config/module",
    source: "https://etzl.fdekyy.com.cn/ 授权测试",
    evidence_json: "[]",
    references_json: "[]",
    fingerprint: "a4adc412bc566171878e1434d6cc3e050a329c0674ee915a3b8e3a61157b98f8",
    version: 1,
    custom_unmapped_metadata_key: "custom-val",
    reproduction_steps: "1. 使用普通账号登录\n2. 请求 /api/v1/admin/users\n3. 响应包含全部用户记录",
    remediation: "在路由中间件中校验管理员角色。",
    confidence: "verified",
  },
};

function hostFor(context) {
  return {
    apiVersion: 1,
    context,
    request: async (method) => {
      if (method === "host.project.outcomes.list") return LIST;
      if (method === "host.project.outcomes.get") return DETAIL;
      throw new Error(`layout harness has no fixture for ${method}`);
    },
  };
}

async function until(check, label) {
  const deadline = Date.now() + 5000;
  for (;;) {
    const found = check();
    if (found) return found;
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

let controller;

// Mounts the list ("list") or opens the first outcome's detail ("detail") the way a user would, with the
// host's theme tokens pushed onto the document root.
async function render(view, tokens) {
  controller?.dispose();
  for (const [key, value] of Object.entries(tokens)) document.documentElement.style.setProperty(`--xsec-${key}`, value);
  const root = document.getElementById("root");
  controller = activate(hostFor(CONTEXT));
  controller.mount(root);
  // Skeleton rows are static (no .item-hit), so wait for a real outcome row.
  await until(() => root.querySelector(".item-hit"), "the project list");
  if (view === "detail") {
    root.querySelector(".item-hit").click();
    await until(() => root.querySelector(".app.is-detail .body h2"), "the outcome detail");
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  return true;
}

// Geometry and colours the test asserts on. Text width is measured with a Range, so a squeezed element
// shows up even when its overflow is hidden.
function measure() {
  const root = document.getElementById("root");
  const box = (node) => node.getBoundingClientRect();
  const inkWidth = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect().width;
  };
  const overlaps = [];
  for (const bar of root.querySelectorAll(".head, .bar")) {
    const kids = [...bar.children]
      .filter((child) => getComputedStyle(child).display !== "none")
      .map((child) => ({ name: child.className || child.tagName, rect: box(child) }))
      .sort((a, b) => a.rect.left - b.rect.left);
    for (let i = 1; i < kids.length; i += 1) {
      if (kids[i - 1].rect.right > kids[i].rect.left + 1) overlaps.push(`${bar.className}: ${kids[i - 1].name} / ${kids[i].name}`);
    }
  }
  const overflow = [...root.querySelectorAll(".app, .head, .bar, .body, .list-wrap, .foot, .kv")]
    .filter((node) => node.scrollWidth > node.clientWidth + 1)
    .map((node) => node.className || node.tagName);
  const kvOverlaps = [];
  const kvLabels = [];
  for (const dt of root.querySelectorAll(".kv dt")) {
    kvLabels.push(dt.textContent);
    const dd = dt.nextElementSibling;
    if (!dd || dd.tagName !== "DD") continue;
    const dtRect = box(dt);
    const ddRect = box(dd);
    const clipped = getComputedStyle(dt).overflowX === "hidden";
    const dtRight = clipped ? dtRect.right : Math.max(dtRect.right, dtRect.left + inkWidth(dt));
    if (dtRight > ddRect.left - 1) kvOverlaps.push(`${dt.textContent} / ${dd.textContent}`);
  }
  const title = root.querySelector(".head .title");
  const crumb = root.querySelector(".crumb-root");
  const cta = root.querySelector(".cta");
  return {
    viewport: window.innerWidth,
    pageWidth: document.documentElement.scrollWidth,
    overflow,
    overlaps,
    kvOverlaps,
    kvLabels,
    background: getComputedStyle(root.querySelector(".app")).backgroundColor,
    title: title && { text: title.textContent, color: getComputedStyle(title).color, squeezed: inkWidth(title) > box(title).width + 1 },
    crumb: crumb && { text: crumb.textContent, squeezed: inkWidth(crumb) > box(crumb).width + 1, color: getComputedStyle(crumb.parentElement).color },
    cta: cta && { width: box(cta).width, labelVisible: getComputedStyle(cta.querySelector(".cta-label")).display !== "none" },
  };
}

window.xsecLayout = { render, measure };
