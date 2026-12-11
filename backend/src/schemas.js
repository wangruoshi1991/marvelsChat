import { z } from "zod";
import { aiIdPattern, friendCodePattern } from "./ai-id.js";
import { messageContextReferencesSchema } from "./ai-context.js";
import { workspaceContextSchema } from "./workspace-discussion-contract.js";
import {
  avatar3dCostVersion,
  avatar3dQualityPresetIds,
} from "./avatar-3d-quality.js";
import {
  MEDIA_RETRIEVAL_CONSENT_VERSION,
} from "./media-retrieval-constants.js";
import { isAgentIdentityTimestamp, isCompleteAgentAvatar } from "../../shared/agent-catalog.js";

const phoneNumberSchema = z.string().trim().regex(/^1[3-9]\d{9}$/, "Phone number must be a valid mainland China mobile number");

const passwordSchema = z.string()
  .min(8)
  .max(128)
  .regex(/[A-Z]/, "Password must include one uppercase letter")
  .regex(/[a-z]/, "Password must include one lowercase letter");

const displayNameSchema = z.string().trim().min(1).max(40);

export const registerSchema = z.object({
  contactType: z.enum(["email", "phone"]),
  email: z.string().email().max(190).optional(),
  phoneNumber: phoneNumberSchema.optional(),
  password: passwordSchema,
  displayName: displayNameSchema,
}).transform((value) => ({
  ...value,
  email: value.email ? value.email.toLowerCase().trim() : null,
  phoneNumber: value.phoneNumber ? value.phoneNumber.replace(/\D/g, "") : null,
})).refine(
  (value) =>
    (value.contactType === "email" && Boolean(value.email)) ||
    (value.contactType === "phone" && Boolean(value.phoneNumber)),
  { message: "Register contact is required", path: ["contactType"] },
);

export const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(190).optional(),
  email: z.string().trim().min(1).max(190).optional(),
  password: z.string().min(1).max(128),
  audience: z.literal("admin").optional(),
}).transform((value) => ({
  identifier: (value.identifier || value.email || "").toLowerCase().trim(),
  password: value.password,
  audience: value.audience,
})).refine((value) => value.identifier.length > 0, {
  message: "Login identifier is required",
  path: ["identifier"],
});

export const accountDeletionSchema = z.object({
  password: z.string().min(1).max(128),
  confirmation: z.literal("DELETE"),
});

export const accountPasswordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordSchema,
}).strict().refine(({ currentPassword, newPassword }) => currentPassword !== newPassword, {
  message: "Choose a password different from your current password",
  path: ["newPassword"],
});

export const messageSchema = z.object({
  content: z.string().trim().max(2000),
  contextRefs: messageContextReferencesSchema,
  attachmentIds: z.array(z.string().uuid()).max(6).optional().default([]),
  stickerId: z.string().uuid().optional(),
  butlerContextReset: z.boolean().optional(),
  agentContextReset: z.boolean().optional(),
  workspaceContext: workspaceContextSchema.optional(),
  contentPreviewContext: z.object({ id: z.string().uuid(), revision: z.number().int().min(1) }).strict().optional(),
  clientMessageId: z.string().uuid().optional(),
  replyToMessageId: z.string().uuid().optional(),
  mentions: z.array(z.object({
    userId: z.union([z.literal("all"), z.string().uuid().transform(value => value.toLowerCase())]),
    start: z.number().int().min(0).max(2000),
    end: z.number().int().min(0).max(2000),
  }).strict()).max(20).optional(),
  clientContext: z.object({
    currentPage: z.string().trim().min(1).max(120).optional(),
    language: z.enum(["zh", "en"]).optional(),
    appearance: z.enum(["light", "dark"]).optional(),
    profileSnapshot: z.object({
      nickname: z.string().trim().max(80).optional(),
      followersCount: z.number().int().min(0).optional(),
      followingCount: z.number().int().min(0).optional(),
      collectionsCount: z.number().int().min(0).optional(),
      miaoPoints: z.number().int().min(0).optional(),
    }).optional(),
    enabledAgentIds: z.array(z.string().trim().min(1).max(80)).max(64).optional(),
  }).optional(),
}).strict().superRefine((value, context) => {
  if (value.stickerId && (!value.clientMessageId || value.content || value.attachmentIds.length || value.contextRefs.length || value.clientContext || value.workspaceContext || value.contentPreviewContext || value.replyToMessageId || value.agentContextReset !== undefined || value.butlerContextReset !== undefined)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["stickerId"], message: "Sticker requires a stable client message ID and cannot combine text, attachments or execution contexts" });
  }
  if (!value.content && !value.attachmentIds.length && !value.stickerId) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["content"],
      message: "Message text or at least one attachment is required" });
  }
  if (value.agentContextReset !== undefined && value.butlerContextReset !== undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["agentContextReset"],
      message: "Specialist and butler context resets cannot be combined" });
  }
  if (value.contentPreviewContext && (!value.clientMessageId || value.workspaceContext || value.agentContextReset !== undefined || value.butlerContextReset !== undefined || value.attachmentIds.length || value.replyToMessageId)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["contentPreviewContext"], message: "Content continuation requires a stable message and cannot combine other workflow contexts" });
  }
  if (!value.workspaceContext) return;
  if (!value.clientMessageId) context.addIssue({ code: z.ZodIssueCode.custom,
    path: ["clientMessageId"], message: "Workspace discussion requires a stable client message ID" });
  if (value.contextRefs.length || value.attachmentIds.length || value.replyToMessageId || value.butlerContextReset !== undefined || value.agentContextReset !== undefined) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["workspaceContext"],
      message: "Workspace discussion cannot include attachments, selected references, reply targets, or conversation context resets" });
  }
});

export const threadPreferencesSchema = z.object({
  muted: z.boolean().optional(),
  pinned: z.boolean().optional(),
  manualUnread: z.boolean().optional(),
  baseRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
}).strict().refine(
  ({ muted, pinned, manualUnread }) => muted !== undefined || pinned !== undefined || manualUnread !== undefined,
  "Provide at least one conversation preference",
);

export const stationConfigSchema = z.object({
  language: z.enum(["zh", "en"]).optional(),
  appearance: z.enum(["light", "dark"]).optional(),
});

export const uiPreferencePreviewRequestSchema = z.object({
  instruction: z.string().trim().min(1).max(1200),
  surface: z.enum(["messages", "miao", "secondFloor"]).optional(),
}).strict();

export const uiPreferenceConfirmRequestSchema = z.object({
  previewId: z.string().uuid(),
  baseRevision: z.number().int().nonnegative(),
}).strict();

export const uiPreferenceResetRequestSchema = z.object({
  baseRevision: z.number().int().nonnegative(),
}).strict();

export const uiPreferenceUndoRequestSchema = z.object({
  baseRevision: z.number().int().nonnegative(),
}).strict();

export const miaoPointLedgerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(80),
});

export const presenceSchema = z.object({
  presenceMode: z.enum(["online", "offline", "hidden"]),
});

const avatarConfigSchema = z
  .object({
    version: z.literal(2).optional().default(2),
    seed: z.string().trim().max(40).optional(),
    body: z.enum(["compact", "standard", "tall", "strong"]).optional(),
    face: z.enum(["soft", "oval", "angular", "round"]).optional(),
    skinTone: z.enum(["porcelain", "warm", "tan", "deep"]).optional(),
    hairStyle: z.enum(["short", "bob", "wave", "curly", "undercut"]).optional(),
    hairColor: z.enum(["black", "brown", "copper", "silver", "blue"]).optional(),
    outfit: z.enum(["street", "campus", "tech", "artist", "sport"]).optional(),
    accent: z.enum(["sunrise", "mint", "sky", "rose", "violet"]).optional(),
    expression: z.enum(["calm", "smile", "focus"]).optional(),
    accessory: z.enum(["none", "glasses", "cap", "headphones", "spark"]).optional(),
    pose: z.enum(["casual", "hello", "ready"]).optional(),
    eyeStyle: z.enum(["round", "bright", "calm", "sharp"]).optional(),
    browStyle: z.enum(["soft", "straight", "bold", "tilt"]).optional(),
    mouthStyle: z.enum(["smile", "calm", "confident", "cute"]).optional(),
    top: z.enum(["hoodie", "shirt", "jacket", "sweater", "uniform"]).optional(),
    bottom: z.enum(["cargo", "jeans", "shorts", "skirt", "track"]).optional(),
    shoes: z.enum(["sneaker", "boot", "canvas", "runner"]).optional(),
    action: z.enum(["stand", "cross-arms", "wave", "soccer", "question", "sit"]).optional(),
  })
  .strict();

const profileIdentityFields = {
  headline: z.string().trim().max(80).optional(),
  publicLocation: z.string().trim().max(120).optional(),
  experienceYears: z.number().int().min(0).max(80).nullable().optional(),
  languages: z.array(z.enum(["zh", "en", "ja", "ko", "fr", "de", "es", "pt", "ru", "ar"]))
    .max(10)
    .refine((codes) => new Set(codes).size === codes.length, "Languages must be unique")
    .optional(),
};

export const profileSelfSchema = z.object({
  nickname: z.string().trim().min(1).max(80),
  avatarText: z.string().trim().min(1).max(8).optional(),
  bio: z.string().trim().max(500).optional().default(""),
  community: z.string().trim().max(120).optional().default(""),
  activityArea: z.string().trim().max(120).optional().default(""),
  avatarConfig: avatarConfigSchema.prefault({}),
  ...profileIdentityFields,
}).strict();

const stationVisibilitySchema = z.enum(["private", "friends", "public"]);

export const stationPostSchema = z
  .object({
    clientRequestId: z.string().uuid().optional(),
    body: z.string().trim().max(5000).optional().default(""),
    locationLabel: z.string().trim().max(120).optional().default(""),
    visibility: stationVisibilitySchema.optional().default("public"),
    agentCapabilities: z
      .array(z.string().trim().min(1).max(80))
      .max(8)
      .optional()
      .default([]),
    mediaAssetIds: z.array(z.string().uuid()).max(9).optional().default([]),
  })
  .superRefine((value, context) => {
    if (!value.body && !value.mediaAssetIds.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Post body or media is required.",
      });
    }
    if (new Set(value.mediaAssetIds).size !== value.mediaAssetIds.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mediaAssetIds"],
        message: "Post media assets must be unique.",
      });
    }
    if (
      new Set(value.agentCapabilities).size !== value.agentCapabilities.length
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["agentCapabilities"],
        message: "Post agent capabilities must be unique.",
      });
    }
  });

export const stationPostParamsSchema = z.object({
  postId: z.string().uuid(),
});

export const stationPostSubmissionParamsSchema = z.object({
  clientRequestId: z.string().uuid(),
});

export const stationPostInteractionSchema = z.object({
  interactionType: z.enum(["like", "favorite"]),
  active: z.boolean(),
});

const stationDiaryFields = {
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(6000),
  mood: z.string().trim().max(40),
  visibility: stationVisibilitySchema,
};

export const stationDiarySchema = z.object({
  ...stationDiaryFields,
  mood: stationDiaryFields.mood.optional().default(""),
  visibility: stationDiaryFields.visibility.optional().default("private"),
});

// PATCH fields have no create-time defaults: an omitted field must never
// overwrite persisted content or visibility during validation.
export const stationDiaryUpdateSchema = z.object(stationDiaryFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one diary field is required.",
  });

export const stationDiaryParamsSchema = z.object({
  entryId: z.string().uuid(),
});

const stationAlbumFields = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000),
  visibility: stationVisibilitySchema,
};

export const stationAlbumSchema = z.object({
  ...stationAlbumFields,
  description: stationAlbumFields.description.optional().default(""),
  visibility: stationAlbumFields.visibility.optional().default("private"),
});

export const stationAlbumUpdateSchema = z.object(stationAlbumFields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one album field is required.",
  });

export const stationAlbumParamsSchema = z.object({
  albumId: z.string().uuid(),
});

export const stationMediaAssetSchema = z.object({
  albumId: z.string().uuid().optional().nullable(),
  kind: z.enum(["image", "video"]).optional().default("image"),
  originalFilename: z.string().trim().max(180).optional().default(""),
  mimeType: z.string().trim().max(120).optional().default(""),
  byteSize: z.number().int().min(0).optional().nullable(),
  width: z.number().int().min(0).optional().nullable(),
  height: z.number().int().min(0).optional().nullable(),
  caption: z.string().trim().max(1000).optional().default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional().default([]),
  metadata: z.record(z.any()).optional().default({}),
});

export const stationMediaAssetUpdateSchema = z
  .object({
    albumId: z.string().uuid().optional().nullable(),
    caption: z.string().trim().max(1000).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one media field is required.",
  });

export const stationMediaTagsSchema = z.object({
  caption: z.string().trim().max(1000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12),
  metadata: z.record(z.any()).optional().default({}),
});

export const stationMediaSearchSchema = z.object({
  query: z.string().trim().max(120).optional().default(""),
  limit: z.coerce.number().int().min(1).max(80).optional().default(40),
});

export const stationMediaAssetParamsSchema = z.object({
  mediaAssetId: z.string().uuid(),
});

const stationMediaMimeTypes = new Set([
  "image/gif",
  "image/heic",
  "image/heif",
  "image/jpeg",
  "image/png",
  "image/webp",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-m4v",
]);

export const stationMediaUploadLimits = Object.freeze({
  image: 25 * 1024 * 1024,
  video: 250 * 1024 * 1024,
});

export const stationMediaUploadUrlSchema = z
  .object({
    mimeType: z
      .string()
      .trim()
      .toLowerCase()
      .transform((value) => (value === "image/jpg" ? "image/jpeg" : value))
      .refine((value) => stationMediaMimeTypes.has(value), {
        message: "Unsupported station media type.",
      }),
    byteSize: z.number().int().min(0).optional().nullable(),
  })
  .superRefine((value, context) => {
    if (value.byteSize === null || value.byteSize === undefined) return;
    const kind = value.mimeType.startsWith("video/") ? "video" : "image";
    if (value.byteSize > stationMediaUploadLimits[kind]) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["byteSize"],
        message: `Station ${kind} exceeds the upload size limit.`,
      });
    }
  });

export const stationMediaUploadCompleteSchema = z.object({
  storageKey: z.string().trim().min(1).max(512),
});

export const mediaRetrievalIdempotencyKeySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{8,160}$/, "Invalid Idempotency-Key header.");

export const mediaRetrievalEnableSchema = z.object({
  consentVersion: z.literal(MEDIA_RETRIEVAL_CONSENT_VERSION),
});

export const mediaRetrievalSearchSchema = z.object({
  query: z.string().trim().min(1).max(240),
  kind: z.enum(["image", "video"]).optional().nullable(),
  albumId: z.string().uuid().optional().nullable(),
  limit: z.coerce.number().int().min(1).max(20).optional().default(10),
});

export const mediaRetrievalReindexSchema = z.object({
  scope: z.enum(["stale", "all"]).optional().default("all"),
  mediaAssetIds: z.array(z.string().uuid()).max(100).optional().default([]),
});

export const mediaRetrievalRunParamsSchema = z.object({
  runId: z.string().uuid(),
});

export const mediaRetrievalEventsQuerySchema = z.object({
  afterSequence: z.coerce.number().int().min(0).optional().default(0),
});

export const mediaRetrievalAdminControlsSchema = z
  .object({
    expectedRevision: z.number().int().min(1).optional(),
    operatorEnabled: z.boolean().optional(),
    providerCallsEnabled: z.boolean().optional(),
    queueEnabled: z.boolean().optional(),
    userDailyRequestLimit: z
      .number()
      .int()
      .max(Number.MAX_SAFE_INTEGER)
      .min(0)
      .nullable()
      .optional(),
    userMonthlyBudgetFen: z
      .number()
      .int()
      .max(Number.MAX_SAFE_INTEGER)
      .min(0)
      .nullable()
      .optional(),
    globalDailyBudgetFen: z
      .number()
      .int()
      .max(Number.MAX_SAFE_INTEGER)
      .min(0)
      .nullable()
      .optional(),
    captionReserveFen: z
      .number()
      .int()
      .max(Number.MAX_SAFE_INTEGER)
      .min(0)
      .optional(),
    embeddingReserveFen: z
      .number()
      .int()
      .max(Number.MAX_SAFE_INTEGER)
      .min(0)
      .optional(),
    lifecycle: z
      .enum([
        "draft",
        "review",
        "sandbox",
        "limited_release",
        "available",
        "suspended",
        "deprecated",
        "removed",
      ])
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one control is required.",
  });

export const stationOutfitSchema = z.object({
  title: z.string().trim().min(1).max(120),
  note: z.string().trim().max(1000).optional().default(""),
  avatarConfig: avatarConfigSchema.prefault({}),
  mediaAssetId: z.string().uuid().optional().nullable(),
  visibility: stationVisibilitySchema.optional().default("private"),
});

const avatar3dPhotoUploadLimit = 10 * 1024 * 1024;

export const avatar3dPhotoUploadSchema = z.object({
  originalFilename: z.string().trim().min(1).max(180),
  mimeType: z.enum(["image/jpeg", "image/png"]),
  byteSize: z.number().int().min(1).max(avatar3dPhotoUploadLimit),
}).strict();

export const avatar3dPhotoCompleteSchema = z.object({}).strict();

export const avatar3dCreateJobSchema = z.object({
  generationMode: z.literal("face_first_multiview"),
  photoId: z.string().uuid(),
  bodyShape: z.enum(["balanced", "slender", "athletic"]),
  pose: z.literal("natural"),
  outfit: z.enum(["business", "smart_casual", "casual", "sport", "formal"]),
  userDescription: z.string().max(240).optional().default(""),
  qualityPreset: z.enum(avatar3dQualityPresetIds),
  acceptedPhotoRights: z.literal(true),
  acceptedAdultSubject: z.literal(true),
  acceptedFaceCompletion: z.literal(true),
  acceptedReferenceCostVersion: z.literal(avatar3dCostVersion),
}).strict();

export const avatar3dIdempotencySchema = z.object({
  idempotencyKey: z.string().uuid(),
}).strict();

export const avatar3dReferenceConfirmSchema = z.object({
  referenceSetId: z.string().uuid(),
  qualityPreset: z.enum(avatar3dQualityPresetIds),
  accepted: z.literal(true),
  acceptedCostVersion: z.literal(avatar3dCostVersion),
}).strict();

export const avatar3dReferenceRejectSchema = z.object({
  referenceSetId: z.string().uuid(),
}).strict();

export const avatar3dPhotoParamsSchema = z.object({ photoId: z.string().uuid() }).strict();
export const avatar3dJobParamsSchema = z.object({ jobId: z.string().uuid() }).strict();
export const avatar3dReferenceImageParamsSchema = z.object({
  jobId: z.string().uuid(),
  view: z.enum(["front", "left", "back", "right"]),
}).strict();
export const avatar3dModelParamsSchema = z.object({ modelId: z.string().uuid() }).strict();

export const stationFileAssetSchema = z.object({
  originalFilename: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().max(160).optional().default("text/plain"),
  byteSize: z.number().int().min(0).max(100 * 1024 * 1024).optional().nullable(),
  content: z.string().max(200_000).optional().default(""),
  metadata: z.record(z.any()).optional().default({}),
});

export const comicDiaryOptionsSchema = z.object({
  style: z.enum(["slice-of-life", "cute", "manga", "storyboard"]).default("slice-of-life"),
  frameCount: z.number().int().min(2).max(8).default(4),
}).strict();

export const stationComicDiaryRequestSchema = z.object({
  prompt: z.string().trim().min(1).max(1200),
  diaryEntryId: z.string().uuid().optional().nullable(),
  mediaAssetIds: z.array(z.string().uuid()).max(20).optional().default([]),
  fileAssetIds: z.array(z.string().uuid()).max(10).optional().default([]),
  ...comicDiaryOptionsSchema.shape,
}).strict();

export const stationComicDiaryParamsSchema = z.object({
  comicDiaryId: z.string().uuid(),
});

export const locationResolveSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export const scanPayloadSchema = z.object({
  payload: z.string().trim().min(1).max(500),
});

export const aiIdSchema = z.object({
  aiId: z.string().trim().regex(aiIdPattern),
});

export const friendRequestSchema = z.object({
  message: z.string().trim().max(200).optional().default(""),
});

export const relationshipTypeSchema = z.object({
  type: z.enum(["following", "followers", "friends"]),
});

export const relationshipPageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(120).optional().default(60),
  beforeCreatedAt: z.string().datetime().optional(),
  beforeRelationId: z.string().uuid().optional(),
}).refine(
  ({ beforeCreatedAt, beforeRelationId }) => Boolean(beforeCreatedAt) === Boolean(beforeRelationId),
  { message: "Relationship cursor requires both fields." },
);

export const profileVisibilitySchema = z.object({
  showBio: z.boolean().optional(),
  showAiId: z.boolean().optional(),
  discoverable: z.boolean().optional(),
  showCounts: z.boolean().optional(),
  showCommunity: z.boolean().optional(),
  showActivityArea: z.boolean().optional(),
  showCollections: z.boolean().optional(),
  showPosts: z.boolean().optional(),
  showAlbum: z.boolean().optional(),
  showDiary: z.boolean().optional(),
  showMusic: z.boolean().optional(),
  showFiles: z.boolean().optional(),
  showFollowingList: z.boolean().optional(),
  showFollowersList: z.boolean().optional(),
});

export const searchHistorySchema = z.object({
  query: z.string().trim().min(1).max(120),
  scope: z.string().trim().min(1).max(40).optional().default("all"),
});

export const searchHistoryParamsSchema = z.object({
  historyId: z.string().uuid(),
});

export const searchUsersSchema = z.object({
  query: z.string().trim().min(2).max(120),
});

export const friendCodeSearchSchema = z.object({
  friendCode: z.string().trim().regex(friendCodePattern),
});

export const eventSchema = z.object({
  eventType: z.string().trim().min(1).max(80),
  targetType: z.string().trim().max(80).optional(),
  targetId: z.string().trim().max(120).optional(),
  payload: z.record(z.any()).optional().default({}),
});

export const limitSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(80),
});

export const adminPageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  // Legacy console callers used limit; it remains accepted while new callers
  // should send page/pageSize for deterministic pagination.
  limit: z.coerce.number().int().min(1).max(200).optional(),
  query: z.string().trim().max(190).optional().default(""),
  sortBy: z.string().trim().min(1).max(40).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
  status: z.string().trim().min(1).max(40).optional(),
  role: z.string().trim().min(1).max(40).optional(),
  agentId: z.string().trim().min(1).max(120).optional(),
  userId: z.string().uuid().optional(),
}).strict().transform((value) => ({ ...value, pageSize: value.pageSize ?? value.limit ?? 50 }));

export const adminUsageWindowSchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
});

export const agentCatalogPatchSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
  identityMark: z.string().trim().min(1).max(40).optional(),
  identityShape: z.enum(["circle", "squircle", "rounded"]).optional(),
  identityColors: z.object({
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    foreground: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  }).strict().optional(),
  status: z.enum(["draft", "review", "published", "unpublished", "archived"]).optional(),
  // Accept the pre-046 request shape at the API boundary, but persist only
  // the lifecycle status column. New callers should send status.
  published: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, {
  message: "Agent catalogue update cannot be empty",
}).refine((value) => !(value.status && value.published !== undefined), {
  message: "Use status or published, not both",
});

export const incrementalSyncSchema = z.object({
  updatedAfter: z.string().datetime().optional(),
});

export const incrementalMessagesSchema = z.object({
  after: z.string().datetime().optional(),
});

export const userStatusSchema = z.object({
  status: z.enum(["active", "disabled"]),
});

export const userRoleSchema = z.object({
  role: z.enum(["user", "admin"]),
});

export const adminPermissionsSchema = z.object({
  permissions: z.array(z.enum([
    "*",
    "users:read",
    "users:write",
    "agents:manage",
    "products:read",
    "products:write",
    "tasks:read",
    "tasks:write",
    "audit:read",
    "model:operate",
  ])).max(16),
});

export const resetPasswordSchema = z.object({
  password: passwordSchema,
});

export const createAdminUserSchema = z.object({
  email: z.string().email().max(190).transform((value) => value.toLowerCase().trim()),
  displayName: displayNameSchema,
  password: passwordSchema,
  role: z.enum(["user", "admin"]).optional().default("user"),
  status: z.enum(["active", "disabled"]).optional().default("active"),
});

export const profileAdminSchema = z.object({
  nickname: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(500).optional().default(""),
  community: z.string().trim().max(120).optional().default(""),
  activityArea: z.string().trim().max(120).optional().default(""),
  ...profileIdentityFields,
}).strict();

export const agentAccessSchema = z.object({
  enabled: z.boolean(),
  consent: z.literal(true).optional(),
  alias: z.string().trim().max(80).optional().default(""),
  grantedScopes: z.array(z.string().trim().min(1).max(80)).optional(),
  albumAIConsentVersion: z.literal(MEDIA_RETRIEVAL_CONSENT_VERSION).optional(),
  productVersionId: z.string().uuid().optional(),
}).superRefine((body, context) => {
  if (body.enabled && body.grantedScopes === undefined) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["grantedScopes"],
      message: "Enabling an Agent requires explicitly confirmed grantedScopes.",
    });
  }
  if (body.enabled && body.consent !== true) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["consent"],
      message: "Enabling an Agent requires explicit product consent.",
    });
  }
}).transform(body => ({ ...body, grantedScopes: body.enabled ? body.grantedScopes : [] }));

export const modelTestSchema = z.object({
  input: z.string().trim().min(1).max(500).optional(),
  role: z.enum(["chat", "planning"]).optional().default("chat"),
});

// Agent release and product publishing contracts. These schemas are strict so
// callers cannot smuggle legacy identity fields or duplicate authorization scopes.
const agentKeySchema = z.string().trim().regex(/^[a-z][a-z0-9-]{0,79}$/);
const versionSchema = z.string().trim().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/);
const scopeSchema = z.string().trim().regex(/^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*)+$/);
const uniqueScopesSchema = z.array(scopeSchema).max(64).refine((scopes) => new Set(scopes).size === scopes.length, "Scopes must be unique");

export const agentIdentitySchema = z.object({
  key: agentKeySchema,
  avatarKind: z.enum(["agent-mark", "agent-image"]),
  avatar: z.object({
    assetId: z.string().uuid(), url: z.string().max(200), sha256: z.string().regex(/^[a-f0-9]{64}$/),
    mimeType: z.literal("image/webp"), width: z.literal(512), height: z.literal(512),
  }).strict().refine(isCompleteAgentAvatar, "Avatar must reference a managed Agent image asset").optional(),
  displayName: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  mark: z.string().trim().min(1).max(40),
  shape: z.enum(["circle", "squircle", "rounded"]),
  colors: z.object({
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    foreground: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }).strict(),
  published: z.boolean(),
  source: z.string().trim().min(1).max(40),
  updatedAt: z.string().refine(isAgentIdentityTimestamp, "updatedAt must be a UTC ISO-8601 timestamp"),
}).strict().refine((identity) => identity.avatarKind === "agent-image" ? Boolean(identity.avatar) : !Object.hasOwn(identity, "avatar"), "Avatar metadata must match avatarKind");

export const createAgentReleaseSchema = z.object({
  agentKey: agentKeySchema,
  identity: agentIdentitySchema,
  sourceReleaseId: z.string().uuid().optional(),
}).strict();

export const agentReleaseSchema = z.object({
  agentKey: agentKeySchema,
  version: versionSchema,
  contractHash: z.string().regex(/^[a-f0-9]{64}$/),
  declaredScopes: uniqueScopesSchema,
  readiness: z.object({ ready: z.boolean(), missing: z.array(z.string().trim().min(1).max(160)).max(64).refine((items) => new Set(items).size === items.length, "Readiness entries must be unique") }).strict(),
  catalogStatus: z.enum(["draft", "review", "published", "unpublished", "archived"]),
  publishedAt: z.string().datetime({ offset: true }).nullable(),
}).strict();

export const productDependencySchema = z.object({
  agentKey: agentKeySchema,
  agentReleaseId: z.string().uuid(),
  version: versionSchema,
  scopes: uniqueScopesSchema,
}).strict();

export const productVersionSchema = z.object({
  productKey: agentKeySchema,
  version: versionSchema,
  displayName: z.string().trim().min(1).max(120),
  description: z.string().max(2000),
  identity: agentIdentitySchema,
  supportedPlatforms: z.array(z.enum(["ios", "android", "web"])).min(1).max(3).refine((items) => new Set(items).size === items.length, "Platforms must be unique"),
  dependencies: z.array(productDependencySchema).min(1).max(64),
  status: z.enum(["draft", "review", "published", "paused", "retired"]),
}).strict();

export const createProductVersionSchema = productVersionSchema.omit({ productKey: true, status: true });
export const updateProductVersionSchema = createProductVersionSchema;

export const entitlementSchema = z.object({
  userId: z.string().trim().min(1).max(80).optional(),
  productId: z.string().trim().min(1).max(80).optional(),
  productVersionId: z.string().trim().min(1).max(80).optional(),
  agentKey: agentKeySchema.optional(),
  grantedScopes: uniqueScopesSchema.optional().default([]),
  contractHash: z.string().regex(/^[a-f0-9]{64}$/).nullable().optional(),
  status: z.enum(["enabled", "disabled", "unavailable", "reconsent_required"]),
}).strict();

export const AGENT_RELEASE_STATUSES = ["draft", "review", "published", "unpublished", "archived"];
export const PRODUCT_STATUSES = ["draft", "review", "published", "paused", "retired"];
export const ENTITLEMENT_STATUSES = ["enabled", "disabled", "unavailable", "reconsent_required"];

const transitions = {
  agent: {
    draft: new Set(["review", "archived"]), review: new Set(["draft", "published", "unpublished"]),
    published: new Set(["unpublished", "archived"]), unpublished: new Set(["review", "published", "archived"]), archived: new Set(),
  },
  product: {
    draft: new Set(["review", "retired"]), review: new Set(["draft", "published"]), published: new Set(["paused", "retired"]),
    paused: new Set(["published", "retired"]), retired: new Set(),
  },
  entitlement: {
    enabled: new Set(["disabled", "unavailable", "reconsent_required"]), disabled: new Set(["enabled", "unavailable", "reconsent_required"]),
    unavailable: new Set(["reconsent_required", "disabled"]), reconsent_required: new Set(["enabled", "disabled", "unavailable"]),
  },
};

const canTransition = (kind, from, to) => Boolean(transitions[kind]?.[from]?.has(to));
export const isValidAgentReleaseTransition = (from, to) => canTransition("agent", from, to);
export const isValidProductVersionTransition = (from, to) => canTransition("product", from, to);
export const isValidEntitlementTransition = (from, to) => canTransition("entitlement", from, to);
