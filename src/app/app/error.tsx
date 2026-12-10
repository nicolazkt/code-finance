"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/workspace/financial-ui";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return (
    <Notice title="Não foi possível carregar esta página">
      <p role="alert">Os dados estão temporariamente indisponíveis.</p>
      <Button
        className="mt-3 border border-border hover:bg-secondary"
        onClick={reset}
      >
        Tentar novamente
      </Button>
    </Notice>
  );
}
