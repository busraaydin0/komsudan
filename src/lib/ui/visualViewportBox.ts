/** iOS klavye ve Safari çubuğu düzen görünümünü küçültmez; görünen alan visualViewport'tadır. */
export function visualViewportBox(input: {
  innerHeight: number;
  visualHeight?: number | null;
  offsetTop?: number | null;
}): { top: number; height: number } {
  const visual = input.visualHeight;
  const height = typeof visual === "number" && visual > 0 ? visual : input.innerHeight;
  const offset = input.offsetTop;
  const top = typeof offset === "number" && offset > 0 ? offset : 0;
  return { top, height };
}

/** Klavye açıkken kod paneli ekranın %40'ına sıkışmasın; alan ve düğme görünsün. */
export function doorPanelMaxRatio(visibleHeight: number): number {
  return visibleHeight > 0 && visibleHeight < 560 ? 0.72 : 0.4;
}
