import { Link } from "@tanstack/react-router";
import { PackageCheckIcon, PackageIcon, PackageXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { TEXT_LINK } from "../../components/references";
import { usePrebuildConfigurationOf } from "../../prebuild-queries";
import { type PrebuildLayerAbsence, type SessionPrebuildLayer, shortDigest } from "./model";

const ABSENCE_TEXT: Partial<Record<PrebuildLayerAbsence, string>> = {
  BuildsPrebuild: "This session builds the repository's prebuild.",
  HostNotAmd64: "The host is not Amd64, and prebuilds only run on Amd64 hosts.",
  HostOutdated: "The host's supervisor is too old for prebuilds. Update the supervisor on the host.",
  NotOnboarded: "The repository has no prebuild.",
  Pending: "The repository's first prebuild was still building.",
  Inactive: "The repository's prebuild is inactive.",
  Failing: "The repository's prebuild was failing when this box started.",
  Failed: "The repository's prebuild had failed when this box started.",
  NoPrebuildYet: "The repository has no finished prebuild yet.",
  NoPrebuildRequested: "The session was started without prebuild.",
};

const Line = ({ icon, label, children }: { icon: ReactNode; label: ReactNode; children: ReactNode }) => (
  <div className="flex items-start gap-2 text-sm">
    <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
    <p className="min-w-0 wrap-anywhere">
      <span className="font-medium">{label}.</span> <span className="text-muted-foreground">{children}</span>
    </p>
  </div>
);

export const SessionPrebuildNote = ({
  tenantId,
  repository,
  layer,
}: {
  tenantId: string;
  repository: string;
  layer: SessionPrebuildLayer;
}) => {
  const configuration = usePrebuildConfigurationOf(tenantId, repository).data;
  const labelled = (label: string): ReactNode =>
    configuration ? (
      <Link
        to="/t/$tenantId/prebuilds/$prebuildConfigurationId"
        params={{ tenantId, prebuildConfigurationId: configuration.prebuildConfigurationId }}
        className={TEXT_LINK}
      >
        {label}
      </Link>
    ) : (
      label
    );
  if (layer.layer === "Hit") {
    return (
      <Line
        icon={<PackageCheckIcon className="size-4 text-[var(--fabric-good)]" aria-hidden />}
        label={labelled("Prebuild hit")}
      >
        Started from prebuild {shortDigest(layer.layerDigest)}. The key files matched, so the install was skipped.
      </Line>
    );
  }
  if (layer.layer === "Miss") {
    return (
      <Line
        icon={<PackageXIcon className="size-4 text-[var(--fabric-warn)]" aria-hidden />}
        label={labelled("Prebuild miss")}
      >
        Started from prebuild {shortDigest(layer.layerDigest)}. The key files changed, so the session ran the install
        itself. Nothing it installs goes into the prebuild.
      </Line>
    );
  }
  if (layer.layer === "None") {
    return (
      <Line icon={<PackageIcon className="size-4" aria-hidden />} label={labelled("No prebuild")}>
        Started on the plain base image. {ABSENCE_TEXT[layer.reason] ?? layer.detail}
      </Line>
    );
  }
  return (
    <Line icon={<PackageIcon className="size-4" aria-hidden />} label={labelled("Prebuild")}>
      This dashboard does not recognise how this box started. Reload the page; an update likely fixes it.
    </Line>
  );
};
