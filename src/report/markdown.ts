// Deterministic report: everything we observed, no LLM. Also used as the
// appendix under an LLM-written report so every [E#] resolves to a source.
import { engines, type ChannelScore } from "../analyze/scorecard.js";
import type { EvidenceBundle } from "../index.js";

const LABEL: Record<string, string> = {
  paid_meta: "유료 · Meta",
  paid_google: "유료 · Google",
  paid_linkedin: "유료 · LinkedIn",
  paid_reddit: "유료 · Reddit",
  paid_tiktok: "유료 · TikTok",
  paid_apple: "유료 · Apple 검색광고",
  organic_tiktok: "오가닉 · TikTok",
  organic_instagram: "오가닉 · Instagram",
  organic_youtube: "오가닉 · YouTube",
  organic_x: "오가닉 · X",
  organic_linkedin: "오가닉 · LinkedIn 페이지",
  seo: "SEO",
  geo: "AI 검색 (GEO)",
  founder_led: "창업자 주도",
  reddit_marketing: "Reddit 마케팅",
  community: "커뮤니티",
  launches: "런치 (HN / PH)",
  app_store: "앱 스토어",
  lifecycle: "라이프사이클 / 이메일",
  affiliate: "제휴 / 추천",
  sales_led: "영업 주도",
};

const STATUS: Record<string, string> = {
  active: "활성",
  likely: "추정",
  dormant: "휴면",
  none: "없음",
  unknown: "확인 불가",
};

export function statusLabel(s: string): string {
  return STATUS[s] ?? s;
}

export const ORIGIN_NOTICE = "원본은 DansUGC의 REM이며 MIT로 개조한다";

const DOTS = ["○○○", "●○○", "●●○", "●●●"];

export function channelLabel(c: string): string {
  return LABEL[c] ?? c;
}

export function scorecardTable(card: ChannelScore[]): string {
  const rows = card.filter(c => c.status !== "unknown" || c.strength > 0);
  return [
    "| 채널 | 상태 | 강도 | 관찰 내용 | 근거 |",
    "|---|---|---|---|---|",
    ...rows.map(c => `| ${channelLabel(c.channel)} | ${statusLabel(c.status)} | ${DOTS[c.strength]} | ${esc(c.signal)} | ${c.evidence.map(e => `[${e}]`).join(" ")} |`),
  ].join("\n");
}

export function evidenceAppendix(bundle: EvidenceBundle): string {
  return [
    "## 근거",
    "",
    ...bundle.evidence.map(e => `- **[${e.id}]** ${e.kind === "derivation" ? "_(도출)_ " : ""}${esc(e.title)}${e.url ? ` — <${e.url}>` : ""}`),
  ].join("\n");
}

export function unknownsSection(bundle: EvidenceBundle): string {
  if (!bundle.unknowns.length) return "";
  return ["## 확인하지 못한 것과 직접 확인하는 방법", "", ...bundle.unknowns.map(u => `- **${channelLabel(String(u.channel))}**: ${esc(u.reason)}${u.manualCheck ? ` → <${u.manualCheck}>` : ""}`)].join("\n");
}

export function renderMarkdown(bundle: EvidenceBundle, opts: { narrative?: string } = {}): string {
  const header = `<sub>reverse-engineer-marketing v${bundle.tool.version} · 하네스 v${bundle.harness.version} (${bundle.harness.sha}) · ${bundle.generatedAt.slice(0, 10)}${bundle.credits.scrapecreators != null ? ` · Scrape Creators 크레딧 ${bundle.credits.scrapecreators}` : ""} · ${ORIGIN_NOTICE}</sub>`;
  const actions = actionsSection(bundle);
  if (opts.narrative) {
    const hasActions = /^## 우리 앱에 적용할 행동\s*$/m.test(opts.narrative);
    return [opts.narrative.trim(), "", "---", "", evidenceAppendix(bundle), "", header, "", hasActions ? "" : actions, ""].filter(x => x !== "").join("\n");
  }

  const top = engines(bundle.scorecard);
  const ev = (src: string) => bundle.evidence.filter(e => e.source === src);
  const section = (title: string, sources: string[]) => {
    const items = sources.flatMap(ev);
    if (!items.length) return "";
    return [`## ${title}`, "", ...items.map(e => `### ${esc(e.title)} [${e.id}]\n\n${e.url ? `<${e.url}>\n\n` : ""}${details(e.data)}`)].join("\n");
  };
  return [
    `# ${bundle.brand} — 고객 확보 방식 분석`,
    "",
    header,
    "",
    top.length ? `**주력 엔진 추정:** ${top.map(c => `${channelLabel(c.channel)} (${c.signal})`).join(" · ")}` : "**주력 엔진 추정:** 근거가 부족합니다. 확인하지 못한 것 목록을 보세요.",
    "",
    "> 근거만 모은 보고서입니다(AI 미사용). 전략 문장이 필요하면 `ANTHROPIC_API_KEY`를 설정해 실행하거나, MCP 서버를 연결해 에이전트가 쓰게 하세요.",
    "",
    "## 채널 점수표",
    "",
    scorecardTable(bundle.scorecard),
    "",
    section("웹사이트, 제안, 퍼널", ["website", "tracking"]),
    section("유료 광고", ["meta_ads", "google_ads", "linkedin_ads", "apple_ads", "reddit_ads"]),
    section("오가닉 소셜", ["tiktok", "instagram", "youtube", "x", "linkedin", "threads"]),
    section("SEO와 AI 검색", ["seo"]),
    section("창업자와 사람", ["founders", "wikidata"]),
    section("커뮤니티와 런치", ["reddit", "hackernews", "producthunt"]),
    section("앱", ["appstore"]),
    section("시간에 따른 포지셔닝", ["wayback"]),
    unknownsSection(bundle),
    "",
    actions,
    "",
  ]
    .filter(s => s !== "")
    .join("\n\n");
}

function details(data: unknown): string {
  const json = JSON.stringify(data, null, 2);
  const body = json.length > 6000 ? `${json.slice(0, 6000)}\n…` : json;
  return `<details><summary>데이터</summary>\n\n\`\`\`json\n${body}\n\`\`\`\n\n</details>`;
}

function esc(s: string): string {
  return s.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

// Fixed template for the last section. REM never writes the actions itself without AI,
// so this only points at evidence IDs the scorecard already cites.
export function actionsSection(bundle: EvidenceBundle): string {
  const top = engines(bundle.scorecard);
  const rows = top.length
    ? top.map(c => `- [ ] (직접 작성) — ${channelLabel(c.channel)} 근거: ${c.evidence.length ? c.evidence.map(e => `[${e}]`).join(" ") : "없음"}`)
    : ["- [ ] (직접 작성) — 근거: 없음"];
  return [
    "## 우리 앱에 적용할 행동",
    "",
    "> 이 칸은 자동으로 채우지 않습니다(없는 사실을 지어내지 않기 위해). 위 근거를 읽고 직접 채우세요.",
    "",
    ...rows,
  ].join("\n");
}
