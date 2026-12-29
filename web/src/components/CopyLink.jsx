// A button that copies a link to the page as it is set up now.
// query: the view as a query string, from link.js.
import { useState } from "react";

export default function CopyLink({ query }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const link = `${window.location.origin}${window.location.pathname}${query}`;
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // The clipboard is closed to pages that are not served securely: show the link instead.
      window.prompt("Copy this link", link);
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button type="button" className="copy-link" aria-live="polite" onClick={copy}>
      {copied ? "Link copied" : "Copy link to this view"}
    </button>
  );
}
