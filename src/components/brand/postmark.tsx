import { useId } from "react";

export function Postmark() {
  const id = useId();
  return (
    <svg
      className="postmark"
      aria-hidden="true"
      viewBox="0 0 202 110"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      {[33, 41, 49, 57, 65, 73].map((y) => (
        <path key={y} d={"M2 " + y + "q13 -6 26 0t26 0t26 0t22 0"} />
      ))}
      <circle cx="148" cy="55" r="51" />
      <circle cx="148" cy="55" r="47" />
      <circle cx="148" cy="55" r="30" />
      <path id={id} stroke="none" d="M110 55a38 38 0 0 1 76 0" />
      <path id={id + "b"} stroke="none" d="M105 55a43 43 0 0 0 86 0" />
      <g
        stroke="none"
        fill="currentColor"
        textAnchor="middle"
        fontSize="11"
        fontWeight="700"
        letterSpacing="2"
      >
        <text>
          <textPath href={"#" + id} startOffset="50%">
            JOB ALERTS
          </textPath>
        </text>
        <text>
          <textPath href={"#" + id + "b"} startOffset="50%">
            BY AIR MAIL
          </textPath>
        </text>
        <circle cx="110" cy="55" r="2.5" />
        <circle cx="186" cy="55" r="2.5" />
      </g>
      <path
        d="m126 51 42-11-15 29-10-11-6 6v-9l31-15-25 18m-17-7 11 4"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
