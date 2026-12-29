// The findings as a row of cards. Selecting one sets up the map and charts to show it, and its
// text takes the place of the prompt under the row. Selecting it again lets go of it.
// views: what each finding's build() returned, by id.
import "./Findings.css";

export default function Findings({ findings, views, activeId, onSelect }) {
  const shown = (id) => (id === activeId ? "current" : undefined);
  return (
    <section className="findings">
      <h2>Findings</h2>
      {/* Read out by screen readers when a finding is chosen, as the text below changes silently. */}
      <p className="visually-hidden" role="status">
        {activeId && views.get(activeId).text}
      </p>
      <div className="finding-cards">
        {findings.map(({ id, title }, index) => (
          <button
            key={id}
            type="button"
            className="finding"
            aria-pressed={id === activeId}
            onClick={() => onSelect(id === activeId ? null : id)}
          >
            <strong>{index + 1}</strong>
            <span>{title}</span>
          </button>
        ))}
      </div>
      {/* The prompt and every finding's text share one spot; see Findings.css. */}
      <div className="finding-detail">
        <div className={activeId ? undefined : "current"}>
          <p className="finding-text">Select a finding to show it on the map and charts.</p>
          <p className="hint">
            These are descriptive results. They do not show why density differs or changed.
          </p>
        </div>
        {findings.map(({ id }) => (
          <p key={id} className={["finding-text", shown(id)].filter(Boolean).join(" ")}>
            {views.get(id).text}
          </p>
        ))}
      </div>
    </section>
  );
}
