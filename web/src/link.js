// The page's view as the query string of a link, and back, so a view can be shared:
//   ?p=Dentist&from=2015&picks=county:37135.1,area:Metro+counties,all&hide=37063
// Anything at its default is left out, so the plain address is the default view. A finding is
// one parameter (?finding=gap), because a finding sets everything else.
import {
  ALL,
  areaKey,
  drawsOneArea,
  forOneArea,
  METRO_AREAS,
  picksFromText,
  pickToText,
  SPREAD,
} from "./comparisons.js";
import { FINDINGS } from "./findings.js";

export const defaultView = (data) => ({
  profession: "Physician",
  compared: [],
  headcount: false,
  startYear: data.years[0],
  year: data.years.at(-1),
  picks: [],
  hidden: [],
  findingId: null,
});

// Colons and commas are left as they are, which a query string allows and is easier to read.
const encode = (value) =>
  encodeURIComponent(value).replace(/%3A/g, ":").replace(/%2C/g, ",").replace(/%20/g, "+");
const listed = (text) => (text ? text.split(",") : []);

export function viewToQuery(view, data) {
  const standard = defaultView(data);
  const changed = (name) => view[name] !== standard[name] && view[name];
  const params = view.findingId
    ? { finding: view.findingId }
    : {
        p: changed("profession"),
        with: view.compared.join(","),
        view: view.headcount && "headcount",
        from: changed("startYear"),
        to: changed("year"),
        picks: view.picks.map(pickToText).join(","),
        hide: view.hidden.join(","),
      };
  const query = Object.entries(params)
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${encode(String(value))}`)
    .join("&");
  return query ? `?${query}` : "";
}

// A link can be typed or edited by hand, so every value is checked against the data and anything
// unknown is dropped. What is left is put through the same rules as a view set up by hand.
export function queryToView(search, data) {
  const params = new URLSearchParams(search);
  const view = defaultView(data);
  const finding = FINDINGS.find(({ id }) => id === params.get("finding"));
  if (finding) return { ...view, findingId: finding.id };

  if (data.professions.includes(params.get("p"))) view.profession = params.get("p");
  view.headcount = params.get("view") === "headcount";
  const others = data.professions.filter((name) => name !== view.profession);
  if (!view.headcount)
    view.compared = others.filter((name) => listed(params.get("with")).includes(name));

  const yearIn = (name) => data.years.find((year) => String(year) === params.get(name));
  const [from, to] = [yearIn("from") ?? view.startYear, yearIn("to") ?? view.year];
  if (from < to) Object.assign(view, { startYear: from, year: to });

  const counties = new Set(
    data.boundaries.features.map(({ properties }) => properties.county_fips),
  );
  const areas = [...METRO_AREAS, ...data.regions].map(areaKey);
  const known = (key) =>
    [SPREAD, ALL, ...areas].includes(key) ||
    (key.startsWith("county:") && counties.has(key.slice(7)));
  const picks = picksFromText(listed(params.get("picks")), known);
  const oneArea = drawsOneArea(view.profession, view.compared, view.headcount);
  view.picks = oneArea ? forOneArea(picks, view.headcount) : picks;
  view.hidden = [...new Set(listed(params.get("hide")))].filter((fips) => counties.has(fips));
  return view;
}
