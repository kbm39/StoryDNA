export default function SectionIntro({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-black/60 dark:text-white/60">{children}</p>
    </div>
  );
}
