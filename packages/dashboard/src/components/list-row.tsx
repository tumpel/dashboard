import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "../lib";

export const ListRow = ({
  selected,
  className,
  render = <button type="button" />,
  ...props
}: useRender.ComponentProps<"button"> & { selected: boolean }) => {
  const row = useRender({
    render,
    props: mergeProps<"button">(
      {
        "aria-current": selected ? "true" : undefined,
        className: cn(
          "grid w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-md px-3 py-2.5 text-left text-sm hover:bg-card/70",
          selected && "bg-card shadow-soft hover:bg-card",
          className,
        ),
      },
      props,
    ),
  });
  return <li>{row}</li>;
};
