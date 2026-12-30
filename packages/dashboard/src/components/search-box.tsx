import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib";
import { Input } from "./ui/input";

const SEARCH_DELAY_MS = 250;
const SEARCH_LIMIT = 200;

export const SearchBox = ({
  hint,
  placeholder = hint,
  search,
  onSearch,
  className,
}: {
  hint: string;
  placeholder?: string;
  search: string;
  onSearch: (search: string) => void;
  className: string;
}) => {
  const [draft, setDraft] = useState(search);
  const [sent, setSent] = useState(search);
  const [applied, setApplied] = useState(search);
  if (applied !== search) {
    setApplied(search);
    if (search !== sent) {
      setSent(search);
      setDraft(search);
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <search className={cn("relative", className)}>
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        type="search"
        aria-label={hint}
        placeholder={placeholder}
        className="bg-card pr-1 pl-9"
        maxLength={SEARCH_LIMIT}
        value={draft}
        onChange={({ target: { value } }) => {
          setDraft(value);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            setSent(value.trim());
            onSearch(value.trim());
          }, SEARCH_DELAY_MS);
        }}
      />
    </search>
  );
};

export const LIST_SEARCH_WIDTH = "w-full sm:w-72 max-sm:[&_input]:h-11";
