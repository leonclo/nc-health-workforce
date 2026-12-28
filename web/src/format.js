import { format } from "d3";

const whole = format(",");
const oneDecimal = format(",.1f");

export const formatCount = (value) => (value == null ? "not published" : whole(value));
export const formatDensity = (value) => (value == null ? "not published" : oneDecimal(value));
