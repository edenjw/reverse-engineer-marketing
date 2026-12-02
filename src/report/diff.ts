// What changed between two runs of the same company — the marketing version of
// REA's compare_application_versions. Competitive monitoring: run REM weekly,
// diff, see new ads, killed ads, audience growth, repositioning.
import { channelLabel, statusLabel } from "./markdown.js";
import type { EvidenceBundle } from "../index.js";
import { TITLE } from "../copy.js";

type Num = number | null;

function metric(b: EvidenceBundle, source: string, titleStart: string | null, key: string): Num {
  const e = b.evidence.find(x => x.source === source && (!titleStart || x.title.startsWith(titleStart)));
  const v = (e?.data as any)?.[key];
  const n = typeof v === "string" ? Number(v.replace(/,/g, "")) : Number(v);
  return Number.isFinite(n) ? n : null;
}

const METRICS: [string, string, string | null, string][] = [
  ["Meta 광고 라이브러리", "meta_ads", null, "totalInLibrary"],
  ["Meta 광고 현재 활성", "meta_ads", null, "activeNow"],
  ["최근 30일 Meta 광고 신규", "meta_ads", null, "launchedLast30d"],
  ["Google 광고(추정치)", "google_ads", null, "estimate"],
  ["Apple 검색광고(EU, 최근 1년)", "apple_ads", TITLE.appleAds, "totalAdsLastYear"],
  ["TikTok 팔로워", "tiktok", null, "followers"],
  ["TikTok 주당 게시", "tiktok", null, "postsPerWeek"],
  ["Instagram 팔로워", "instagram", null, "followers"],
  ["X 팔로워", "x", null, "followers"],
  ["YouTube 구독자", "youtube", null, "subscribers"],
  ["LinkedIn 팔로워", "linkedin", null, "followers"],
  ["색인 URL(사이트맵)", "seo", TITLE.sitemap, "totalUrls"],
  ["콘텐츠 갱신(90일)", "seo", TITLE.sitemap, "blogPostsLast90d"],
  ["App Store 평점 수", "appstore", TITLE.appStore, "ratingCount"],
];

export interface RunDiff {
  from: { generatedAt: string; harness: string };
  to: { generatedAt: string; harness: string };
  brand: string;
  metrics: { name: string; before: Num; after: Num; delta: Num }[];
  channels: { channel: string; before: string; after: string }[];
  positioning: { before?: string; after?: string } | null;
  content: { platform: string; added: { title?: string; text?: string; url: string; date?: string }[]; removed: number }[];
}

export function diffRuns(a: EvidenceBundle, b: EvidenceBundle): RunDiff {
  const [older, newer] = a.generatedAt <= b.generatedAt ? [a, b] : [b, a];
  const metrics = METRICS.map(([name, src, title, key]) => {
    const before = metric(older, src, title, key);
    const after = metric(newer, src, title, key);
    return { name, before, after, delta: before != null && after != null ? Math.round((after - before) * 100) / 100 : null };
  }).filter(m => m.before != null || m.after != null);

  const card = (x: EvidenceBundle) => Object.fromEntries(x.scorecard.map(c => [c.channel, `${statusLabel(c.status)} ${c.strength}/3`]));
  const ca = card(older);
  const cb = card(newer);
  const channels = Object.keys({ ...ca, ...cb })
    .filter(k => ca[k] !== cb[k])
    .map(k => ({ channel: channelLabel(k), before: ca[k] ?? "—", after: cb[k] ?? "—" }));

  const pitch = (x: EvidenceBundle) => {
    const d = x.evidence.find(e => e.source === "website" && e.title.startsWith(TITLE.homepage))?.data as any;
    return d ? String(d.h1?.[0] ?? d.title ?? "") : undefined;
  };
  const pa = pitch(older);
  const pb = pitch(newer);

  const ids = new Set((older.content ?? []).map(c => c.id));
  const newIds = new Set((newer.content ?? []).map(c => c.id));
  const platforms = [...new Set([...(older.content ?? []), ...(newer.content ?? [])].map(c => c.platform))];
  const content = platforms
    .map(p => ({
      platform: p,
      added: (newer.content ?? []).filter(c => c.platform === p && !ids.has(c.id)).map(c => ({ title: c.title, text: c.text?.slice(0, 160), url: c.url, date: c.date })),
      removed: (older.content ?? []).filter(c => c.platform === p && !newIds.has(c.id)).length,
    }))
    .filter(x => x.added.length || x.removed);

  return {
    from: { generatedAt: older.generatedAt, harness: older.harness.sha },
    to: { generatedAt: newer.generatedAt, harness: newer.harness.sha },
    brand: newer.brand,
    metrics,
    channels,
    positioning: pa !== pb ? { before: pa, after: pb } : null,
    content,
  };
}

const fmt = (n: Num) => (n == null ? "—" : n.toLocaleString("en-US"));

export function renderDiff(d: RunDiff): string {
  const lines = [
    `# ${d.brand}에서 달라진 점`,
    "",
    `${d.from.generatedAt.slice(0, 10)} → ${d.to.generatedAt.slice(0, 10)}`,
    "",
    "## 수치",
    "",
    "| 지표 | 이전 | 이후 | 변화 |",
    "|---|---|---|---|",
    ...d.metrics.map(m => `| ${m.name} | ${fmt(m.before)} | ${fmt(m.after)} | ${m.delta == null ? "—" : `${m.delta > 0 ? "+" : ""}${fmt(m.delta)}`} |`),
  ];
  if (d.channels.length) lines.push("", "## 채널 변화", "", ...d.channels.map(c => `- **${c.channel}**: ${c.before} → ${c.after}`));
  if (d.positioning) lines.push("", "## 포지셔닝", "", `- 이전: "${d.positioning.before ?? "—"}"`, `- 이후: "${d.positioning.after ?? "—"}"`);
  if (d.content.length) {
    lines.push("", "## 새로 보이거나 사라진 게시/광고(수집 표본 기준)");
    for (const c of d.content) {
      lines.push("", `### ${c.platform}: 신규 ${c.added.length}건, 더 이상 보이지 않음 ${c.removed}건`);
      for (const a of c.added.slice(0, 8)) lines.push(`- ${a.date ?? ""} ${a.title ?? a.text ?? ""} — <${a.url}>`.trim());
    }
  }
  if (lines.length < 10) lines.push("", "_측정할 수 있는 변화가 없습니다._");
  lines.push("", "_실행마다 표본이 다를 수 있습니다. \"더 이상 보이지 않음\"은 새 표본에 없다는 뜻이며, 삭제되었다는 뜻은 아닙니다._");
  return lines.join("\n");
}
