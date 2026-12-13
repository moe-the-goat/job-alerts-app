// Always render the actual value, including before hydration or when browsers
// pause animation frames. Only the presentation animates when the count changes.
export function CountUp({
  value,
  className,
}: {
  value: number;
  className?: string;
}) {
  return (
    <span key={value} className={className} data-run-count="">
      {value.toLocaleString("en-US")}
    </span>
  );
}
