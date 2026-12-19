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
      badgeClass: 'text-[#EAFBFF] border-[#00CFFF]/55 bg-[#00CFFF]/14',
      Icon: ShieldCheck,
    };
  }
  if (status === 'external-3d-candidate') {
    return {
      label: 'Authorised 3D Candidates Found',
      badgeClass: 'text-[#A8E8FF] border-[#00A6FF]/45 bg-[#00A6FF]/12',
      Icon: Layers,
    };
  }
  if (status === 'procedural-schematic') {
    return {
      label: 'Conceptual Schematic Available',
      badgeClass: 'text-[#A8E8FF] border-[#00A6FF]/35 bg-[#020B18]/85',
      Icon: CheckCircle2,
    };
  }
  return {
    label: 'Grounded Specs · Verified GLB Not Loaded',
    badgeClass: 'text-[#A8E8FF]/85 border-[#A8E8FF]/30 bg-[#020B18]/80',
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
      className="relative z-20 w-[min(94vw,660px)] max-h-[72dvh] overflow-y-auto border border-[#00CFFF]/38 bg-[#020B18]/95 p-5 sm:p-6 shadow-[0_0_54px_rgba(0,166,255,0.16)] space-y-4"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 border text-[10px] font-mono uppercase tracking-[0.14em] ${meta.badgeClass}`}
            >
              <StatusIcon className="w-3 h-3" />
              <span>{dossier.trustLabel || 'Approximate'} · {meta.label}</span>
            </span>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#00CFFF]/85">
              Confidence: {dossier.confidence}
            </span>
            {dossier.cached && (
              <span className="text-[10px] font-mono uppercase text-[#A8E8FF]/65">
                Cached
              </span>
            )}
          </div>
          <h2
            className="mt-2 text-2xl sm:text-[28px] font-medium text-[#EAFBFF] leading-tight tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {dossier.objectName}
          </h2>
          <p className="mt-0.5 text-xs text-[#00CFFF]/82">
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
          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#A8E8FF]/70 hover:text-[#EAFBFF] hover:bg-[#00A6FF]/12 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grounded Overview */}
      <p className="text-sm text-[#EAFBFF]/90 leading-relaxed">{dossier.summary}</p>

      {/* Dimensions, Powertrain, Interior */}
      <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
        {dossier.dimensions && (
          <div className="border border-[#00A6FF]/24 bg-[#010409]/78 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#00CFFF]">
              Verified Dimensions
            </p>
            <p className="mt-1 text-[#EAFBFF] leading-snug">{dossier.dimensions}</p>
          </div>
        )}
        {dossier.powertrainOrMaterial && (
          <div className="border border-[#00A6FF]/24 bg-[#010409]/78 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#00CFFF]">
              Powertrain / Material
            </p>
            <p className="mt-1 text-[#EAFBFF] leading-snug">
              {dossier.powertrainOrMaterial}
            </p>
          </div>
        )}
        {dossier.interiorDetails && (
          <div className="sm:col-span-2 border border-[#00A6FF]/24 bg-[#010409]/78 p-3">
            <p className="text-[10px] font-mono uppercase tracking-wider text-[#00CFFF]">
              Interior / Architecture Notes
            </p>
            <p className="mt-1 text-[#EAFBFF] leading-snug">
              {dossier.interiorDetails}
            </p>
          </div>
        )}
      </div>

      {dossier.keySpecs.length > 0 && (
        <ul className="grid sm:grid-cols-2 gap-1.5 text-xs text-[#EAFBFF]/88 border-t border-[#00A6FF]/20 pt-3">
          {dossier.keySpecs.map((spec) => (
            <li key={spec} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#00CFFF] shrink-0" />
              <span>{spec}</span>
            </li>
          ))}
        </ul>
      )}

      {/* Authorised 3D Repository Candidates */}
      {dossier.repoCandidates.length > 0 && (
        <div className="border-t border-[#00A6FF]/20 pt-3 space-y-2">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]">
            Authorised 3D Repository Matches (Sketchfab Public API)
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {dossier.repoCandidates.slice(0, 4).map((cand) => (
              <a
                key={`${cand.provider}-${cand.id}`}
                href={cand.viewerUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start gap-2.5 border border-[#00A6FF]/24 bg-[#010409]/80 hover:border-[#00CFFF]/65 p-2.5 transition-colors"
              >
                {cand.thumbnailUrl && (
                  <img
                    src={cand.thumbnailUrl}
                    alt={cand.name}
                    className="w-14 h-11 object-cover shrink-0 border border-[#00A6FF]/24"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-[#EAFBFF] truncate group-hover:text-[#00CFFF]">
                    {cand.name}
                  </p>
                  <p className="text-[10px] text-[#A8E8FF]/70 truncate">
                    by {cand.author}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#00CFFF]/90 truncate">
                    {cand.license}
                    {cand.faceCount ? ` · ${cand.faceCount.toLocaleString()} tris` : ''}
                  </p>
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-[#00CFFF]/75 shrink-0 mt-0.5" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Grounded Web Sources */}
      {dossier.sources.length > 0 && (
        <div className="border-t border-[#00A6FF]/20 pt-3 space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]">
            Verified Web Sources
          </p>
          <div className="flex flex-wrap gap-1.5">
            {dossier.sources.map((src) => (
              <a
                key={src.url}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#00A6FF]/30 bg-[#010409] hover:border-[#00CFFF] text-[11px] text-[#A8E8FF] transition-colors"
              >
                <span className="max-w-[200px] truncate">{src.title}</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Real Provider Search Trail */}
      {dossier.searchedProviders && dossier.searchedProviders.length > 0 && (
        <div className="border-t border-[#00A6FF]/20 pt-3 space-y-1.5">
          <p className="text-[10px] font-mono uppercase tracking-[0.16em] text-[#00CFFF]">
            Free 3D Repository Check (Ordered)
          </p>
          <div className="space-y-1 text-[11px]">
            {dossier.searchedProviders.map((prov) => (
              <div
                key={prov.name}
                className="flex flex-wrap items-center justify-between gap-2 bg-[#010409]/76 border border-[#00A6FF]/18 px-2.5 py-1.5"
              >
                <span className="font-medium text-[#EAFBFF]">{prov.name}</span>
                <span
                  className={
                    prov.status === 'matched'
                      ? 'text-[#00CFFF]'
                      : prov.status === 'error'
                        ? 'text-[#f09ca3]'
                        : 'text-[#A8E8FF]/70'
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
      <div className="border-t border-[#00A6FF]/20 pt-3 text-[11px] text-[#A8E8FF]/75 space-y-1">
        <p className="text-[#EAFBFF]/90">{dossier.limitationNote}</p>
        <p>{dossier.reconstructionNote}</p>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {dossier.directModelSource && onViewDirectGlb && (
          <button
            type="button"
            onClick={onViewDirectGlb}
            className="min-h-[38px] px-4 border border-[#00CFFF]/60 bg-[#00CFFF]/18 hover:bg-[#00CFFF]/28 text-xs font-medium text-[#EAFBFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Open 3D Hologram</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLoadLocalGlb}
          className="min-h-[38px] px-4 border border-[#00A6FF]/48 bg-[#00A6FF]/14 hover:bg-[#00CFFF]/24 text-xs font-medium text-[#EAFBFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Load .GLB File</span>
        </button>

        {!dossier.directModelSource && onViewPlaceholder && (
          <button
            type="button"
            onClick={onViewPlaceholder}
            className="min-h-[38px] px-4 border border-[#00A6FF]/35 bg-[#010409] hover:border-[#00CFFF] text-xs font-medium text-[#A8E8FF] cursor-pointer transition-colors"
          >
            Wireframe Placeholder (Approximate)
          </button>
        )}

        {dossier.geoLocation && onShowOnGlobe && (
          <button
            type="button"
            onClick={onShowOnGlobe}
            className="min-h-[38px] px-4 border border-[#00CFFF]/45 bg-[#00A6FF]/14 hover:bg-[#00CFFF]/24 text-xs font-medium text-[#EAFBFF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Pin on 3D Globe</span>
          </button>
        )}

        {suggestedCompare && onCompare && (
          <button
            type="button"
            onClick={() => onCompare(suggestedCompare)}
            className="min-h-[38px] px-4 border border-[#00A6FF]/35 bg-[#010409] hover:border-[#00CFFF] text-xs font-medium text-[#A8E8FF] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Compare with {suggestedCompare}</span>
          </button>
        )}

        {dossier.localAsset?.closestSchematic && onViewSchematic && (
          <button
            type="button"
            onClick={onViewSchematic}
            className="min-h-[38px] px-4 border border-[#00A6FF]/28 bg-[#010409] hover:border-[#00CFFF]/55 text-xs text-[#A8E8FF] cursor-pointer transition-colors"
          >
            Schematic Alternative (Reconstructed)
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="min-h-[38px] px-4 border border-[#0068B5]/45 bg-[#010409] hover:border-[#00CFFF]/55 text-xs text-[#A8E8FF]/80 cursor-pointer transition-colors"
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
      className="relative z-20 w-[min(95vw,760px)] max-h-[72dvh] overflow-y-auto border border-[#00CFFF]/38 bg-[#020B18]/95 p-5 sm:p-6 shadow-[0_0_54px_rgba(0,166,255,0.16)] space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-[#00CFFF]">
            <Scale className="w-3.5 h-3.5" />
            <span>Live Grounded Comparison</span>
          </p>
          <h2
            className="mt-1 text-xl sm:text-[26px] font-medium text-[#EAFBFF] tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {comparison.left.objectName} vs {comparison.right.objectName}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Return to core"
          className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center text-[#A8E8FF]/70 hover:text-[#EAFBFF] hover:bg-[#00A6FF]/12 cursor-pointer"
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
              className="border border-[#00A6FF]/24 bg-[#010409]/78 p-4 space-y-2.5"
            >
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 border text-[9px] font-mono uppercase tracking-wider ${m.badgeClass}`}
              >
                {m.label}
              </span>
              <h3 className="text-base font-semibold text-[#EAFBFF]">
                {item.objectName}
              </h3>
              {item.dimensions && (
                <p className="text-xs text-[#A8E8FF]">
                  <span className="text-[#A8E8FF]/65">Size: </span>
                  {item.dimensions}
                </p>
              )}
              {item.powertrainOrMaterial && (
                <p className="text-xs text-[#EAFBFF]/88">
                  <span className="text-[#A8E8FF]/65">Build: </span>
                  {item.powertrainOrMaterial}
                </p>
              )}
              <p className="text-xs text-[#A8E8FF]/78 leading-snug line-clamp-3">
                {item.summary}
              </p>
              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-[#00CFFF]/85">
                  {item.sources.length} sources · {item.repoCandidates.length} 3D matches
                </span>
                <button
                  type="button"
                  onClick={() => onInspectOne(item)}
                  className="text-[11px] font-medium text-[#00CFFF] hover:text-[#EAFBFF] underline cursor-pointer"
                >
                  Open dossier
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {comparison.highlights.length > 0 && (
        <ul className="space-y-1.5 text-xs text-[#EAFBFF]/88 border-t border-[#00A6FF]/20 pt-3">
          {comparison.highlights.map((h) => (
            <li key={h} className="flex items-start gap-2">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#00CFFF] shrink-0" />
              <span>{h}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
