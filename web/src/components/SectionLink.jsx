// A link to a part of the page, by its id. It scrolls there and tints that part briefly, so the
// reader sees where the link led. Whether the scroll is smooth is set in styles.css.
export default function SectionLink({ to, children }) {
  const show = (event) => {
    event.preventDefault();
    const section = document.getElementById(to);
    section.scrollIntoView();
    section.animate([{ backgroundColor: "#cce3fd" }, { backgroundColor: "transparent" }], {
      duration: 2500,
      easing: "ease-in",
    });
  };
  return (
    <a href={`#${to}`} onClick={show}>
      {children}
    </a>
  );
}
