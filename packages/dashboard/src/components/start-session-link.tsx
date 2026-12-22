import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";
import { Button } from "./ui/button";

export const StartSessionLink = ({ tenantId, ...props }: { tenantId: string } & ComponentProps<typeof Button>) => (
  <Button
    nativeButton={false}
    render={
      <Link
        to="/t/$tenantId/sessions/new"
        params={{ tenantId }}
        search={{ source: [], persona: [], repo: [], issue: [], model: [], prompt: [] }}
      />
    }
    {...props}
  />
);
