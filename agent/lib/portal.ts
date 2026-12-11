import type { InboxItem } from "./types";
import { emailLinks, htmlToText } from "./util";

// shortcut: Lejebolig only (its alert emails carry tracking links, and its listing pages are public);
// add a tracker + listing pattern per portal when another one sends link-only alerts.
const TRACKER = /^https:\/\/[\w-]+\.lejebolig\.dk\/(ls\/)?click\?/i;
const LISTING = /^https:\/\/www\.lejebolig\.dk\/lejebolig\/\d+\//i;
const MAX_PAGES = 8;
const opts = () => ({ headers: { "user-agent": "boligvagt/1.0" }, signal: AbortSignal.timeout(10_000) });

/**
 * For alert emails that only link to their listings: the text of each linked listing page,
 * or null when the email has no such links. Links come from inbound email, so only click
 * trackers and listing pages are ever requested: "unsubscribe" and "not relevant" links
 * resolve to other URLs and are dropped unvisited.
 */
export async function linkedListingPages(item: Pick<InboxItem, "text" | "html">): Promise<string | null> {
  const pages = new Map<string, string>();
  let failure: unknown;
  for (let url of emailLinks(item.text, item.html)) {
    if (pages.size >= MAX_PAGES) break;
    try {
      for (let hop = 0; hop < 3 && TRACKER.test(url); hop++) {
        url = (await fetch(url, { ...opts(), redirect: "manual" })).headers.get("location") ?? "";
      }
      if (!LISTING.test(url)) continue;
      url = url.replace(/[?#].*$/, "");
      if (pages.has(url)) continue;
      const res = await fetch(url, opts());
      if (!res.ok || !LISTING.test(res.url)) continue; // listing removed, or a login wall
      const html = await res.text();
      pages.set(url, htmlToText(/<article[\s\S]*<\/article>/i.exec(html)?.[0] ?? html).slice(0, 2_500));
    } catch (err) {
      failure = err;
    }
  }
  if (pages.size === 0) {
    if (failure) throw failure; // the portal was unreachable: let the pipeline retry this email
    return null;
  }
  return [...pages].map(([url, text]) => `Listing page: ${url}\n${text}`).join("\n\n---\n\n");
}
