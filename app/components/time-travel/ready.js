/** A page tells a travel waiting under the cover that it has drawn. */
export const READY_EVENT = "timetravel:ready";

export function signalTravelReady() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(READY_EVENT, { detail: { path: window.location.pathname } }));
}
