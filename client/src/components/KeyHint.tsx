// A small key cap on a button ("B"), showing its keyboard shortcut.
// Only on devices with a mouse or trackpad: phones and tablets don't get one.
export function KeyHint({ children, className = "" }: { children: string; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={`hidden min-w-5 items-center justify-center rounded-md px-1 font-body text-[11px] leading-5 tracking-normal opacity-70 ring-1 ring-current pointer-fine:inline-flex ${className}`}
    >
      {children}
    </kbd>
  );
}
