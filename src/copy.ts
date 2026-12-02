/** Evidence title prefixes. Collectors write them; scorecard and rem diff look them up with startsWith. */
export const TITLE = {
  pixels: "광고/어트리뷰션 픽셀",
  noPixels: "홈페이지에서 광고 픽셀을 찾지 못함",
  stack: "마케팅 스택",
  sitemap: "사이트맵",
  noSitemap: "읽을 수 있는 사이트맵 없음",
  topGoogle: "Google 상위 결과",
  aiStance: "AI 검색 대응",
  redditMarketing: "Reddit 마케팅",
  redditMentions: "Reddit 언급",
  redditRanking: "Google에 노출된 Reddit 글",
  affiliate: "제휴/파트너 프로그램",
  demo: "데모/영업 문의 페이지",
  monetization: "수익화",
  homepage: "홈페이지 포지셔닝",
  appleAds: "Apple 검색광고",
  appStore: "App Store",
} as const;

export const PAGE_KIND: Record<string, string> = {
  pricing: "가격",
  about: "소개",
  affiliate: "제휴",
  demo: "데모",
  blog: "블로그",
};

export function pageKinds(keys: string[]): string {
  return keys.map(k => PAGE_KIND[k] ?? k).join(", ");
}
