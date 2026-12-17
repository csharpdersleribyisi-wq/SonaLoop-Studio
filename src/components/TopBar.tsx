import type { StudioMode } from "../types/studio";

interface TopBarProps {
  onSelectMode: (mode: StudioMode) => void;
  onNewLoop: () => void;
}

export function TopBar({ onSelectMode, onNewLoop }: TopBarProps) {
  return (
    <header className="border-b border-[#232A38] bg-[#0B0E14]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-[1380px] items-center justify-between gap-8 px-6 py-4">
        <a
          href="#composer"
          onClick={(e) => {
            e.preventDefault();
            onSelectMode("composer");
            document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
          }}
          className="font-display text-lg font-semibold tracking-tight text-[#F3F5F8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5984E]"
        >
          SonaLoop Studio
        </a>

        <nav
          aria-label="Primary studio navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#9BA3B4]"
        >
          <a
            href="#composer"
            onClick={(e) => {
              e.preventDefault();
              onSelectMode("composer");
              document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="hover:text-[#F3F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Composer
          </a>
          <a
            href="#composer"
            onClick={(e) => {
              e.preventDefault();
              onSelectMode("scene");
              document.getElementById("composer")?.scrollIntoView({ behavior: "smooth" });
            }}
            className="hover:text-[#F3F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Scene Lab
          </a>
          <a
            href="#session-loops"
            className="hover:text-[#F3F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Session Loops
          </a>
          <a
            href="#export-guide"
            className="hover:text-[#F3F5F8] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Licensing
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onNewLoop}
            className="rounded-lg bg-[#E5984E] px-4 py-2 text-xs font-semibold text-[#0B0E14] hover:bg-[#EEAA67] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5984E]"
          >
            New Loop
          </button>
        </div>
      </div>
    </header>
  );
}
