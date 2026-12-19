import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Layers,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type { ComparisonPayload, ResearchDossier } from '../types';

interface ResearchCardProps {
  dossier: ResearchDossier;
  onClose: () => void;
  onLoadLocalGlb: () => void;
  onViewPlaceholder?: () => void;
  onViewDirectGlb?: () => void;
  onViewSchematic?: () => void;
  onShowOnGlobe?: () => void;
  onCompare?: (otherQuery: string) => void;
}

function statusMeta(status: ResearchDossier['verificationStatus']) {
  if (status === 'verified-glb') {
    return {
      label: 'Verified 3D GLB Loaded',
      badgeClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/12',
      Icon: ShieldCheck,
    };
  }
  if (status === 'external-3d-candidate') {
    return {
      label: 'Authorised 3D Candidates Found',
      badgeClass: 'text-cyan-200 border-cyan-400/40 bg-cyan-500/12',
      Icon: Layers,
    };
  }
  if (status === 'procedural-schematic') {
    return {
      label: 'Conceptual Schematic Available',
      badgeClass: 'text-sky-200 border-sky-400/35 bg-sky-500/12',
      Icon: CheckCircle2,
    };
  }
  return {
    label: 'Grounded Specs · Verified GLB Not Loaded',
    badgeClass: 'text-amber-200 border-amber-400/35 bg-amber-500/12',
    Icon: ShieldAlert,
  };
}

export function ResearchCardOverlay({
  dossier,
  onClose,
  onLoadLocalGlb,
  onViewPlaceholder,
  onViewDirectGlb,
  onViewSchematic,
  onShowOnGlobe,
  onCompare,
}: ResearchCardProps) {
  const meta = statusMeta(dossier.verificationStatus);
  const StatusIcon = meta.Icon;

  const isFortuner = dossier.objectName.toLowerCase().includes('fortuner');
  const isSeltos = dossier.objectName.toLowerCase().includes('seltos');
  const suggestedCompare = isFortuner
    ? 'Kia Seltos'
    : isSeltos
      ? 'Toyota Fortuner'
      : null;

  return (
    <div
      role="dialog"
      aria-label={`Research dossier for ${dossier.objectName}`}
      className="relative z-20 w-[min(94vw,660px)] max-h-[72dvh] overflow-y-auto rounded-2xl border border-cyan-400/40 bg-[#040d1d]/94 p-5 sm:p-6 shadow-[0_0_64px_rgba(0,180,255,0.2)] space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-[0.14em] ${meta.badgeClass}`}
            >
              <StatusIcon className="w-3 h-3" />
              <span>{dossier.trustLabel || 'Approximate'} · {meta.label}</span>
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-200/75">
              Confidence: {dossier.confidence}
            </span>
            {dossier.cached && (
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Cached
              </span>
            )}
          </div>
          <h2
            className="mt-2 text-xl sm:text-2xl font-semibold text-[#e6f7ff] leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {dossier.objectName}
          </h2>
          <p className="mt-0.5 text-xs text-cyan-200/75">
            {[
              dossier.manufacturer,
              dossier.generation,
              dossier.year,
              dossier.variant,
              dossier.category,
            ]
              .filter(Boolean)
              .join(' · ') || 'Live Research Dossier'}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Return to core"
          className="min-h-[34px] min-w-[34px] rounded-full inline-flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grounded Overview */}
      <p className="text-sm text-slate-200 leading-relaxed">{dossier.summary}</p>

      {/* Dimensions, Powertrain, Interior */}
      <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
        {dossier.dimensions && (
          <div className="rounded-xl border border-cyan-500/20 bg-[#06152c]/80 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
              Verified Dimensions
            </p>
            <p className="mt-1 text-slate-100 leading-snug">{dossier.dimensions}</p>
          </div>
        )}
        {dossier.powertrainOrMaterial && (
          <div className="rounded-xl border border-cyan-500/20 bg-[#06152c]/80 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
              Powertrain / Material
            </p>
            <p className="mt-1 text-slate-100 leading-snug">
              {dossier.powertrainOrMaterial}
            </p>
          </div>
        )}
        {dossier.interiorDetails && (
          <div className="sm:col-span-2 rounded-xl border border-cyan-500/20 bg-[#06152c]/80 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
              Interior / Architecture Notes
            </p>
            <p className="mt-1 text-slate-100 leading-snug">
              {dossier.interiorDetails}
            </p>
          </div>
        )}
      </div>

      {dossier.keySpecs.length > 0 && (
        <ul className="grid sm:grid-cols-2 gap-1.5 text-xs text-slate-200 border-t border-cyan-500/20 pt-3">
          {dossier.keySpecs.map((spec) => (
            <li key={spec} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
              <span>{spec}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Authorised 3D Repository Candidates (Sketchfab API v3) */}
      {dossier.repoCandidates.length > 0 && (
        <div className="border-t border-cyan-500/20 pt-3 space-y-2">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
            Authorised 3D Repository Matches (Sketchfab Public API)
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {dossier.repoCandidates.slice(0, 4).map((cand) => (
              <a
                key={`${cand.provider}-${cand.id}`}
                href={cand.viewerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-2.5 rounded-xl border border-cyan-400/22 bg-[#071832]/85 hover:border-cyan-300/60 p-2.5 transition-colors"
              >
                {cand.thumbnailUrl && (
                  <img
                    src={cand.thumbnailUrl}
                    alt={cand.name}
                    className="w-14 h-11 rounded-lg object-cover shrink-0 border border-cyan-500/20"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#e6f7ff] truncate group-hover:text-cyan-200">
                    {cand.name}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">
                    by {cand.author}
                  </p>
                  <p className="mt-0.5 text-[10px] text-cyan-300/90 truncate">
                    {cand.license}
                    {cand.faceCount ? ` · ${cand.faceCount.toLocaleString()} tris` : ''}
                  </p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-cyan-400/70 shrink-0 mt-0.5" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Grounded Web Sources */}
      {dossier.sources.length > 0 && (
        <div className="border-t border-cyan-500/20 pt-3 space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
            Verified Web Sources (Google Search Grounding)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {dossier.sources.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-cyan-400/25 bg-[#071832] hover:border-cyan-300/60 text-[11px] text-cyan-200 transition-colors"
              >
                <span className="max-w-[200px] truncate">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Real Provider Search Trail (No Fake Searching) */}
      {dossier.searchedProviders && dossier.searchedProviders.length > 0 && (
        <div className="border-t border-cyan-500/20 pt-3 space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
            Free 3D Repository Check (Ordered)
          </p>
          <div className="space-y-1 text-[11px]">
            {dossier.searchedProviders.map((prov) => (
              <div
                key={prov.name}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#051226]/70 border border-cyan-500/15 px-2.5 py-1.5"
              >
                <span className="font-medium text-slate-200">{prov.name}</span>
                <span
                  className={
                    prov.status === 'matched'
                      ? 'text-emerald-300'
                      : prov.status === 'error'
                        ? 'text-rose-300'
                        : 'text-amber-200/85'
                  }
                >
                  {prov.detail}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Honest Data-to-3D Pipeline & Limitation Disclosure */}
      <div className="border-t border-cyan-500/20 pt-3 text-[11px] text-slate-400 space-y-1">
        <p className="text-slate-300">{dossier.limitationNote}</p>
        <p>{dossier.reconstructionNote}</p>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {dossier.directModelSource && onViewDirectGlb && (
          <button
            type="button"
            onClick={onViewDirectGlb}
            className="min-h-[38px] px-4 rounded-full border border-emerald-400/55 bg-emerald-500/18 hover:bg-emerald-500/28 text-xs font-medium text-emerald-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Open 3D Hologram</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLoadLocalGlb}
          className="min-h-[38px] px-4 rounded-full border border-cyan-400/55 bg-cyan-500/20 hover:bg-cyan-500/32 text-xs font-medium text-[#e6f7ff] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Load .GLB File</span>
        </button>

        {!dossier.directModelSource && onViewPlaceholder && (
          <button
            type="button"
            onClick={onViewPlaceholder}
            className="min-h-[38px] px-4 rounded-full border border-amber-400/40 bg-amber-500/12 hover:bg-amber-500/22 text-xs font-medium text-amber-100 cursor-pointer transition-colors"
          >
            Wireframe Placeholder (Approximate)
          </button>
        )}

        {dossier.geoLocation && onShowOnGlobe && (
          <button
            type="button"
            onClick={onShowOnGlobe}
            className="min-h-[38px] px-4 rounded-full border border-sky-400/40 bg-sky-500/16 hover:bg-sky-500/26 text-xs font-medium text-sky-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Pin on 3D Globe</span>
          </button>
        )}

        {suggestedCompare && onCompare && (
          <button
            type="button"
            onClick={() => onCompare(suggestedCompare)}
            className="min-h-[38px] px-4 rounded-full border border-cyan-400/30 bg-[#081a36] hover:border-cyan-300/60 text-xs font-medium text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Compare with {suggestedCompare}</span>
          </button>
        )}

        {dossier.localAsset?.closestSchematic && onViewSchematic && (
          <button
            type="button"
            onClick={onViewSchematic}
            className="min-h-[38px] px-4 rounded-full border border-cyan-500/25 bg-[#061327] hover:border-cyan-300/45 text-xs text-slate-200 cursor-pointer transition-colors"
          >
            Schematic Alternative (Reconstructed)
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="min-h-[38px] px-4 rounded-full border border-slate-600/35 bg-[#050e1c] hover:border-cyan-400/40 text-xs text-slate-300 cursor-pointer transition-colors"
        >
          Clear Stage
        </button>
      </div>
    </div>
  );
}

interface ComparisonCardProps {
  comparison: ComparisonPayload;
  onClose: () => void;
  onInspectOne: (dossier: ResearchDossier) => void;
}

export function ComparisonCardOverlay({
  comparison,
  onClose,
  onInspectOne,
}: ComparisonCardProps) {
  return (
    <div
      role="dialog"
      aria-label={`Comparison: ${comparison.left.objectName} vs ${comparison.right.objectName}`}
      className="relative z-20 w-[min(95vw,760px)] max-h-[72dvh] overflow-y-auto rounded-2xl border border-cyan-400/40 bg-[#040d1d]/94 p-5 sm:p-6 shadow-[0_0_64px_rgba(0,180,255,0.2)] space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
            <Scale className="w-3.5 h-3.5" />
            <span>Live Grounded Comparison</span>
          </p>
          <h2
            className="mt-1 text-lg sm:text-2xl font-semibold text-[#e6f7ff]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {comparison.left.objectName} vs {comparison.right.objectName}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Return to core"
          className="min-h-[34px] min-w-[34px] rounded-full inline-flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        {[comparison.left, comparison.right].map((item) => {
          const m = statusMeta(item.verificationStatus);
          return (
            <div
              key={item.objectName}
              className="rounded-xl border border-cyan-500/25 bg-[#06152c]/85 p-4 space-y-2.5"
            >
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-mono uppercase tracking-wider ${m.badgeClass}`}
              >
                {m.label}
              </span>
              <h3 className="text-base font-semibold text-[#e6f7ff]">
                {item.objectName}
              </h3>
              {item.dimensions && (
                <p className="text-xs text-cyan-200/90">
                  <span className="text-slate-400">Size: </span>
                  {item.dimensions}
                </p>
              )}
              {item.powertrainOrMaterial && (
                <p className="text-xs text-slate-200">
                  <span className="text-slate-400">Build: </span>
                  {item.powertrainOrMaterial}
                </p>
              )}
              <p className="text-xs text-slate-300 leading-snug line-clamp-3">
                {item.summary}
              </p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-cyan-300/80">
                  {item.sources.length} sources · {item.repoCandidates.length} 3D matches
                </span>
                <button
                  type="button"
                  onClick={() => onInspectOne(item)}
                  className="text-[11px] font-medium text-cyan-200 hover:text-white underline cursor-pointer"
                >
                  Open dossier
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {comparison.highlights.length > 0 && (
        <ul className="space-y-1.5 text-xs text-slate-200 border-t border-cyan-500/20 pt-3">
          {comparison.highlights.map((h) => (
            <li key={h} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />
              <span>{h}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
