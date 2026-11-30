import { projectMediaRetrievalDiagnostic } from "./media-retrieval-errors.js";

export class MediaRetrievalProviderError extends Error {
  constructor(code, message = "Media retrieval service is unavailable.", status = 503, diagnostic = null) {
    super(message);
    this.name = "MediaRetrievalProviderError";
    this.code = code;
    this.status = status;
    this.diagnostic = projectMediaRetrievalDiagnostic(diagnostic);
  }
}
