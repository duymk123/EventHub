export function CircularLoading({ label = "Đang tải trang" }: { label?: string }) {
  return (
    <div className="circular-loading" role="status" aria-label={label}>
      <span className="circular-loading-orbit" aria-hidden="true">
        <span />
      </span>
      <span className="circular-loading-label">{label}</span>
    </div>
  );
}
