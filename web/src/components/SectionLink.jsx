// A link to a part of the page, by its id. It scrolls there smoothly and tints that part briefly,
// so the reader sees where the link led.
export default function SectionLink({ to, children }) {
  const show = (event) => {
    event.preventDefault();
    const section = document.getElementById(to);
    section.scrollIntoView({ behavior: "smooth" });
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
