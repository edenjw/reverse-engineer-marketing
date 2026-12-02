// Deterministic channel scorecard: no LLM, every row cites evidence ids.
// The LLM (or your agent) interprets; this decides what was actually observed.
import { CHANNELS, type Channel, type Evidence, type EvidenceStore } from "../evidence.js";
import { TITLE } from "../copy.js";

export type Status = "active" | "likely" | "dormant" | "none" | "unknown";

export interface ChannelScore {
  channel: Channel;
  status: Status;
  /** 0–3: how much this channel looks like a growth engine for them. */
  strength: 0 | 1 | 2 | 3;
  signal: string;
  evidence: string[];
}

const d = (e: Evidence | undefined) => (e?.data ?? {}) as any;

export function scorecard(store: EvidenceStore): ChannelScore[] {
  const tracking = store.find("tracking", TITLE.pixels) ?? store.find("tracking", TITLE.noPixels);
  const stack = store.find("tracking", TITLE.stack);
  const pixels: any[] = d(tracking).pixels ?? [];
  const tags: any[] = d(stack).tags ?? [];
  const has = (id: string) => pixels.some(p => p.id === id) || tags.some(t => t.id === id);
  const unknown = (c: Channel) => store.unknowns.find(u => u.channel === c);
  const out = new Map<Channel, ChannelScore>();
  const set = (channel: Channel, status: Status, strength: number, signal: string, ev: (Evidence | undefined)[]) =>
    out.set(channel, { channel, status, strength: Math.max(0, Math.min(3, strength)) as ChannelScore["strength"], signal, evidence: ev.filter(Boolean).map(e => e!.id) });

  // Paid ------------------------------------------------------------------
  const meta = store.bySource("meta_ads")[0];
  if (meta) {
    const m = d(meta);
    const a = Number(m.activeNow ?? m.activeInSample ?? 0);
    const total = Number(m.totalInLibrary ?? 0);
    const longest = m.longestRunning?.[0]?.runningDays ?? m.longestRunningActive?.[0]?.runningDays ?? 0;
    if (a > 0) set("paid_meta", "active", a >= 30 ? 3 : a >= 8 ? 2 : 1, `현재 활성 ${a}건, 라이브러리 ${total}건, 30일 신규 ${m.launchedLast30d}건, 최장 집행 ${longest}일`, [meta]);
    else if (total > 0) set("paid_meta", "dormant", total >= 30 ? 2 : 1, `라이브러리 광고 ${total}건, 모두 일시중지(마지막 집행 ${m.lastRan ?? "?"}), 최장 집행 ${longest}일`, [meta]);
    else set("paid_meta", "none", 0, "Meta 페이지는 있으나 라이브러리에 광고 없음", [meta]);
  } else pixelOnly("paid_meta", "meta_pixel", "Meta 픽셀 설치됨");

  const google = store.bySource("google_ads")[0];
  if (google) {
    const g = d(google);
    set("paid_google", g.shownLast30d > 0 ? "active" : g.estimate > 0 ? "dormant" : "none", g.estimate >= 50 ? 3 : g.estimate >= 10 ? 2 : g.estimate > 0 ? 1 : 0, `광고 약 ${g.estimate}건, 최근 30일 노출 ${g.shownLast30d}건`, [google]);
  } else pixelOnly("paid_google", "google_ads", "Google Ads 전환 태그 설치됨");

  const li = store.bySource("linkedin_ads")[0];
  const liSample = d(li).sample?.length ?? 0;
  if (li && liSample) set("paid_linkedin", "active", liSample >= 10 ? 2 : 1, `라이브러리 표본에서 해당 광고주 광고 ${liSample}건`, [li]);
  else pixelOnly("paid_linkedin", "linkedin_insight", "LinkedIn Insight Tag 설치됨", li);

  const apple = store.bySource("apple_ads").filter(e => "totalAdsLastYear" in d(e) || ("appId" in d(e) && !("apps" in d(e))));
  if (apple.length) {
    const total = apple.reduce((n, e) => n + Number(d(e).totalAdsLastYear ?? 0), 0);
    const live = apple.reduce((n, e) => n + Number(d(e).liveInSample ?? 0), 0);
    if (total) set("paid_apple", live ? "active" : "dormant", total >= 200 ? 3 : total >= 30 ? 2 : 1, `최근 1년 EU App Store 광고 ${total.toLocaleString("en-US")}건, 표본 중 게재 중 ${live}건`, apple);
    else set("paid_apple", "none", 0, "Apple EU 광고 저장소에 App Store 광고 없음(다른 지역은 확인 불가)", apple);
  } else pixelOnly("paid_apple", "apple_search_ads", "사이트에 Apple 검색광고 어트리뷰션 있음");

  pixelOnly("paid_tiktok", "tiktok_pixel", "TikTok 픽셀 설치됨");
  pixelOnly("paid_reddit", "reddit_pixel", "Reddit 픽셀 설치됨");

  function pixelOnly(channel: Channel, pixel: string, label: string, ev?: Evidence) {
    if (has(pixel)) set(channel, "likely", 1, `${label}(광고 라이브러리로 확인되지 않음)`, [tracking, ev]);
    else if (ev) set(channel, "none", 0, "광고도 픽셀도 없음", [ev, tracking]);
    else set(channel, "unknown", 0, unknown(channel)?.reason ?? "확인하지 않음", [tracking]);
  }

  // Organic social ----------------------------------------------------------
  const social = (channel: Channel, source: "tiktok" | "instagram" | "x", reachKey: string) => {
    const e = store.bySource(source)[0];
    if (!e) return set(channel, "unknown", 0, unknown(channel)?.reason ?? "계정을 찾지 못함", []);
    const x = d(e);
    const followers = Number(x.followers ?? 0);
    const reach = Number(x[reachKey] ?? 0);
    const cadence = Number(x.postsPerWeek ?? 0);
    const dormant = x.lastPostDaysAgo != null && x.lastPostDaysAgo > 45;
    const strength = dormant ? 0 : (followers >= 100_000 || reach >= 50_000 ? 3 : followers >= 10_000 || reach >= 5_000 ? 2 : cadence >= 1 ? 1 : 0);
    set(channel, dormant ? "dormant" : cadence > 0 ? "active" : "none", strength, e.title.replace(/^[^:]+:\s*/, ""), [e]);
  };
  social("organic_tiktok", "tiktok", "medianViewsRecent");
  social("organic_instagram", "instagram", "medianLikes");
  social("organic_x", "x", "medianViews");

  const yt = store.bySource("youtube")[0];
  if (yt) {
    const subs = Number(d(yt).subscribers ?? 0);
    set("organic_youtube", subs > 0 ? "active" : "none", subs >= 100_000 ? 3 : subs >= 10_000 ? 2 : subs > 500 ? 1 : 0, yt.title.replace(/^[^:]+:\s*/, ""), [yt]);
  } else set("organic_youtube", "unknown", 0, unknown("organic_youtube")?.reason ?? "채널을 찾지 못함", []);

  const lic = store.bySource("linkedin")[0];
  if (lic) {
    const x = d(lic);
    const recent = (x.recentPosts ?? []).filter((p: any) => p.date && Date.now() - Date.parse(p.date) < 30 * 86_400_000).length;
    set("organic_linkedin", recent ? "active" : "dormant", x.followers >= 100_000 ? 3 : x.followers >= 10_000 ? 2 : recent ? 1 : 0, `팔로워 ${x.followers?.toLocaleString?.("en-US") ?? "?"}명, 최근 30일 게시 ${recent}건(표본)`, [lic]);
  } else set("organic_linkedin", "unknown", 0, unknown("organic_linkedin")?.reason ?? "회사 페이지를 찾지 못함", []);

  // SEO / GEO ---------------------------------------------------------------
  const sm = store.find("seo", TITLE.sitemap) ?? store.find("seo", TITLE.noSitemap);
  const top = store.find("seo", TITLE.topGoogle);
  if (sm) {
    const s = d(sm);
    const fams = (s.sections ?? []).filter((x: any) => x.programmatic).length;
    const total = s.totalUrls ?? 0;
    const strength = fams && total >= 1000 ? 3 : (s.blogPostsLast90d ?? 0) >= 6 || total >= 300 ? 2 : total >= 30 ? 1 : 0;
    set("seo", strength ? "active" : "none", strength, `색인 URL ${total}개, 프로그램형 계열 ${fams}개, 90일 콘텐츠 갱신 ${s.blogPostsLast90d ?? 0}건`, [sm, top]);
  } else set("seo", "unknown", 0, "SEO 수집 실패", []);

  const geo = store.find("seo", TITLE.aiStance);
  if (geo) {
    const g = d(geo);
    const blocked = Object.entries(g.robots?.aiBots ?? {}).filter(([, v]) => v === "blocked").map(([k]) => k);
    set("geo", g.llmsTxt ? "active" : "none", g.llmsTxt ? 1 : 0, `${g.llmsTxt ? "llms.txt 게시됨" : "llms.txt 없음"}${blocked.length ? `, ${blocked.join(", ")} 차단` : ""}`, [geo]);
  }

  // People / community / launches --------------------------------------------
  const fo = store.bySource("founders")[0];
  if (fo) {
    const list: any[] = Array.isArray(fo.data) ? (fo.data as any[]) : [];
    const checked = list.some(f => f.linkedinFollowers != null || f.x?.followers != null);
    const best = Math.max(0, ...list.map(f => Math.max(Number(f.linkedinFollowers ?? 0), Number(f.x?.followers ?? 0))));
    const posting = list.some(f => f.postsRecently);
    const names = list.slice(0, 3).map(f => f.name).join(", ");
    if (!list.length) set("founder_led", "unknown", 0, "창업자 이름을 찾지 못함", [fo]);
    else if (!checked) set("founder_led", "unknown", 0, `창업자: ${names} (청중 규모는 미확인)`, [fo]);
    else set("founder_led", posting ? "active" : best ? "dormant" : "none", best >= 25_000 && posting ? 3 : best >= 5_000 && posting ? 2 : posting ? 1 : 0, fo.title.replace(/^[^:]+:\s*/, ""), [fo]);
  } else set("founder_led", "unknown", 0, unknown("founder_led")?.reason ?? "확인하지 않음", []);

  const rm = store.find("reddit", TITLE.redditMarketing);
  const rmen = store.find("reddit", TITLE.redditMentions);
  const rseo = store.find("reddit", TITLE.redditRanking);
  if (rm) {
    const x = d(rm);
    const affiliated = (x.affiliatedPosts?.length ?? 0) + (x.affiliatedComments?.length ?? 0);
    const wau = Number(x.ownSubreddit?.weeklyActive ?? 0);
    const owned = Boolean(x.ownSubreddit?.linkedFromSite) || Boolean(x.ownSubreddit?.brandNamed) || /brand-named|브랜드명/.test(x.ownSubreddit?.note ?? "");
    const strength = affiliated >= 5 || (owned && wau >= 5_000) ? 3 : affiliated >= 2 || (owned && wau >= 500) ? 2 : affiliated || owned ? 1 : 0;
    set("reddit_marketing", strength ? "active" : has("reddit_pixel") ? "likely" : "none", strength || (has("reddit_pixel") ? 1 : 0), `브랜드/창업자 게시+댓글 ${affiliated}건${owned ? `, r/${x.ownSubreddit.name} 주간 활성 ${wau.toLocaleString("en-US")}명` : ""}${has("reddit_pixel") ? ", Reddit 픽셀" : ""}`, [rm, rseo, tracking]);
  } else set("reddit_marketing", has("reddit_pixel") ? "likely" : "unknown", has("reddit_pixel") ? 1 : 0, unknown("reddit_marketing")?.reason ?? "확인하지 않음", [tracking]);

  if (rmen) {
    const x = d(rmen);
    const threads: any[] = x.topThreads ?? [];
    const hot = threads.filter(t => t.score >= 50).length;
    const ranking = (d(rseo) as any[]).length ?? 0;
    set("community", threads.length ? "active" : "none", hot >= 3 || ranking >= 5 ? 2 : threads.length >= 3 ? 1 : 0, `${rmen.title.replace(new RegExp("^" + TITLE.redditMentions + ":\\s*"), "")}${ranking ? `; Google에 노출된 Reddit 글 ${ranking}건` : ""}`, [rmen, rseo]);
  } else set("community", "unknown", 0, unknown("community")?.reason ?? "확인하지 않음", []);

  const hn = store.bySource("hackernews")[0];
  const ph = store.bySource("producthunt")[0];
  const best = Math.max(0, ...((d(hn) as any[]).map?.(x => x.points ?? 0) ?? [0]));
  const launched = best > 0 || ph || has("producthunt_badge");
  set("launches", launched ? "active" : "none", best >= 300 ? 3 : best >= 100 || ph ? 2 : launched ? 1 : 0, [hn?.title, ph?.title].filter(Boolean).join("; ") || "HN/PH 흔적 없음", [hn, ph]);

  const app = store.bySource("appstore");
  if (app.length) {
    const ratings = Math.max(0, ...app.map(a => Number(d(a).ratingCount ?? 0)));
    set("app_store", "active", ratings >= 10_000 ? 3 : ratings >= 1_000 ? 2 : 1, app.map(a => a.title).join("; "), app);
  } else set("app_store", "none", 0, "App Store/Play 앱을 찾지 못함", []);

  // Funnel motion -------------------------------------------------------------
  const email = tags.filter(t => t.category === "email");
  set("lifecycle", email.length ? "active" : "unknown", email.length ? 1 : 0, email.length ? `이메일/라이프사이클 도구: ${email.map(t => t.name).join(", ")}` : "클라이언트에서 보이는 이메일 도구 없음(대부분 서버 쪽에서 동작)", [stack]);

  const affPage = store.find("website", TITLE.affiliate);
  const affTags = tags.filter(t => t.category === "affiliate");
  set("affiliate", affPage || affTags.length ? "active" : "none", affPage && affTags.length ? 2 : affPage || affTags.length ? 1 : 0, [affPage && `프로그램 페이지${d(affPage).commission ? ` (${d(affPage).commission})` : ""}`, affTags.length && `${affTags.map(t => t.name).join(", ")}로 추적됨`].filter(Boolean).join("; ") || "제휴 프로그램을 찾지 못함", [affPage, stack]);

  const demo = store.find("website", TITLE.demo);
  const money = store.find("website", TITLE.monetization);
  const salesTags = tags.filter(t => t.implies === "sales_led");
  const contact = Boolean(d(money).contactSales);
  const salesScore = (demo ? 1 : 0) + (salesTags.length ? 1 : 0) + (contact ? 1 : 0);
  set("sales_led", salesScore ? "active" : "none", salesScore, [demo && "데모 페이지", contact && "영업 문의 요금제", salesTags.length && `${salesTags.map(t => t.name).join(", ")}`].filter(Boolean).join("; ") || "셀프서브만 확인됨", [demo, money, stack]);

  return CHANNELS.map(c => out.get(c) ?? { channel: c, status: "unknown" as const, strength: 0 as const, signal: "확인하지 않음", evidence: [] });
}

/** The 1–3 channels doing the heavy lifting, strongest first. */
export function engines(card: ChannelScore[]): ChannelScore[] {
  return card.filter(c => c.strength >= 2 && (c.status === "active" || c.status === "likely")).sort((a, b) => b.strength - a.strength).slice(0, 4);
}
