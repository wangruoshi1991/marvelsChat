import crypto from "node:crypto";
import {
  MEDIA_RETRIEVAL_VISUAL_ONTOLOGY_VERSION,
  MEDIA_RETRIEVAL_VISUAL_GRAMMAR_VERSION,
  analyzeVisualQuerySource,
  normalizeVisualRawQuery,
  verifyVisualQuerySource,
} from "./media-retrieval-visual-language.js";
import { validateMediaRetrievalParserResponse } from "./media-retrieval-parser-response.js";

export const MEDIA_RETRIEVAL_EMBEDDING_POLICY_VERSION = "media-retrieval-semantic-visual-policy-v13";
const MEDIA_RETRIEVAL_EMBEDDING_NORMALIZATION_VERSION = "nfkc-whitespace-v1";
const MEDIA_RETRIEVAL_VISUAL_EMBEDDING_INPUT_KIND = "media-retrieval-source-visual-embedding-v3";
const MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION = "semantic-v2";

const hash = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const uniqueTerms = values => [...new Set(values.map(value => value.normalize("NFKC").trim()))];
const uniqueConstraints = values => [...new Set(values.map(normalizeSemanticText).filter(Boolean))];
const textHashFor = ({ policyVersion, ontologyVersion, grammarVersion, normalizationVersion, serializationVersion, coverageDigest, text, visualConstraints }) =>
  hash({ policyVersion, ontologyVersion, grammarVersion, normalizationVersion, serializationVersion, coverageDigest, text, visualConstraints });
const normalizeSemanticText = value => value.normalize("NFKC").replace(/\p{Cc}/gu, " ").replace(/\s+/gu, " ").trim();

const baseInput = (source, mode = "blocked", reasonCode = null) => {
  const input = {
    kind: MEDIA_RETRIEVAL_VISUAL_EMBEDDING_INPUT_KIND,
    policyVersion: MEDIA_RETRIEVAL_EMBEDDING_POLICY_VERSION,
    ontologyVersion: MEDIA_RETRIEVAL_VISUAL_ONTOLOGY_VERSION,
    grammarVersion: MEDIA_RETRIEVAL_VISUAL_GRAMMAR_VERSION,
    normalizationVersion: MEDIA_RETRIEVAL_EMBEDDING_NORMALIZATION_VERSION,
    serializationVersion: MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION,
    ...source, visualConstraints: [], text: "", identityTerms: [], mode, reasonCode,
  };
  return { ...input, textHash: textHashFor({ ...input, text: "" }) };
};

const semanticTextContainsIdentity = ({ text, identityTerms }) => identityTerms.some(term => {
  const normalized = term.normalize("NFKC").toLocaleLowerCase();
  const compared = text.normalize("NFKC").toLocaleLowerCase();
  if (/\p{Script=Han}/u.test(normalized)) return compared.includes(normalized);
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escaped}(?:$|[^\\p{L}\\p{N}])`, "u").test(compared);
});

// There is one semantic extraction path. Missing, uncertain, malformed or
// source-incomplete parsing cannot switch to a vocabulary or exact-search mode.
// Identity-only search is an explicitly classified request, never a fallback.
export function buildVisualEmbeddingInput({ rawQuery, candidate } = {}) {
  const raw = normalizeVisualRawQuery(rawQuery);
  const source = analyzeVisualQuerySource(raw);
  const blocked = reason => baseInput(source, "blocked", reason);
  if (!raw || raw.length > 240) return blocked("query-source-unverifiable");
  const parsed = validateMediaRetrievalParserResponse(candidate);
  if (!parsed.ok) return blocked(parsed.reasonCode);
  if (parsed.candidate.parseConfidence !== "high") return blocked("parser-confidence-unverifiable");
  const spans = parsed.candidate.spans;
  if (!spans.length || spans.map(span => span.text).join("") !== raw) return blocked("parser-source-unverifiable");
  const identities = spans.filter(span => span.role === "identity").map(span => span.text.trim());
  const visual = spans.filter(span => span.role === "visual").map(span => span.text);
  if (identities.some(term => !term || term.length > 80) || identities.length > 12 || visual.length > 11) {
    return blocked("parser-source-unverifiable");
  }
  const identityTerms = uniqueTerms(identities);
  const text = normalizeSemanticText(visual.join(" "));
  if (!text) return identityTerms.length ? { ...baseInput(source, "exact-only"), identityTerms } : blocked("visual-clause-missing");
  const visualConstraints = uniqueConstraints([...visual, text]);
  if (!visualConstraints.length || visualConstraints.length > 12 || text.length > 240 ||
    semanticTextContainsIdentity({ text, identityTerms })) return blocked("parser-visual-unverifiable");
  const input = {
    ...baseInput(source, "semantic"), identityTerms, visualConstraints,
    semanticSerializationVersion: MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION,
    semanticText: text, text: `${MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION} ${text}`,
  };
  return { ...input, textHash: textHashFor({ ...input, text }) };
}

export function verifyVisualEmbeddingInput(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    value.kind !== MEDIA_RETRIEVAL_VISUAL_EMBEDDING_INPUT_KIND ||
    value.policyVersion !== MEDIA_RETRIEVAL_EMBEDDING_POLICY_VERSION ||
    value.ontologyVersion !== MEDIA_RETRIEVAL_VISUAL_ONTOLOGY_VERSION ||
    value.grammarVersion !== MEDIA_RETRIEVAL_VISUAL_GRAMMAR_VERSION ||
    value.normalizationVersion !== MEDIA_RETRIEVAL_EMBEDDING_NORMALIZATION_VERSION ||
    value.mode !== "semantic" || value.reasonCode !== null ||
    value.serializationVersion !== MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION ||
    value.semanticSerializationVersion !== MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION ||
    typeof value.semanticText !== "string" || !Array.isArray(value.identityTerms) ||
    value.identityTerms.length > 12 || value.identityTerms.some(term => typeof term !== "string" || !term.trim() || term.length > 80) ||
    !Array.isArray(value.visualConstraints) || !value.visualConstraints.length || value.visualConstraints.length > 12 ||
    value.visualConstraints.some(term => typeof term !== "string" || !term.trim() || term.length > 240)) {
    throw new TypeError("Visual embedding input is not visual-safe.");
  }
  const representation = verifyVisualQuerySource(value);
  const text = normalizeSemanticText(value.semanticText);
  const identityTerms = uniqueTerms(value.identityTerms);
  const visualConstraints = uniqueConstraints(value.visualConstraints);
  if (!text || text.length > 240 || value.semanticText !== text ||
    semanticTextContainsIdentity({ text, identityTerms }) ||
    visualConstraints.length !== value.visualConstraints.length || !visualConstraints.includes(text) ||
    visualConstraints.some(constraint => !text.includes(constraint))) {
    throw new TypeError("Semantic visual embedding input is invalid.");
  }
  const expectedTextHash = textHashFor({ ...value, text, visualConstraints });
  if (value.text !== `${MEDIA_RETRIEVAL_SEMANTIC_SERIALIZATION_VERSION} ${text}` || value.textHash !== expectedTextHash) {
    throw new TypeError("Visual embedding input does not match its safe serialization.");
  }
  return {
    kind: value.kind, policyVersion: value.policyVersion, ontologyVersion: value.ontologyVersion,
    grammarVersion: value.grammarVersion, normalizationVersion: value.normalizationVersion,
    serializationVersion: value.serializationVersion, ...representation,
    semanticSerializationVersion: value.semanticSerializationVersion,
    semanticText: text, text: value.text, textHash: expectedTextHash,
    identityTerms, visualConstraints, mode: "semantic", reasonCode: null,
  };
}

// Only the classified visual text is passed to the embedding encoder.
export function toProviderVisualEmbeddingInput(value) {
  return { ...verifyVisualEmbeddingInput(value), identityTerms: [] };
}
