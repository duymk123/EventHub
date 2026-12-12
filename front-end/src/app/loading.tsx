import { CircularLoading } from "@/components/ui/circular-loading";

export default function Loading() {
  return (
    <div className="route-loading container" aria-busy="true">
      <CircularLoading />
      <div className="route-loading-content" aria-hidden="true">
        <div className="skeleton h-16! w-1/2 mb-10" />
        <div className="skeleton h-5! w-1/3 mb-8" />
      </div>
      <div className="skeleton-grid">
        {[0, 1, 2, 3].map((i) => (
          <div className="skeleton" key={i} />
        ))}
      </div>
    </div>
  );
}
