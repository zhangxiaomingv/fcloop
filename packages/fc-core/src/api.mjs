// fc-core 程序化 API（fc-studio / CLI / 外部脚本统一入口）
export {KIT, KIT_BIN, KIT_PACKAGES, KIT_CORE, KIT_PIPELINE, KIT_SCRIPTS, KIT_SPEC, KIT_SCENES, KIT_ASSETS, KIT_TEMPLATES} from '../pipeline/common.mjs';
export {
  versionInfo,
  projectStatus,
  pinProjects,
  newProject,
  setupEnv,
  runStage,
  runProject,
  bundleProject,
  runBatch,
  acceptProject,
  selftestProject,
  STAGES,
} from './ops.mjs';
export {defaultProjectsRoot, discoverProjectPaths, projectSummary, listProjects, getProject} from './projects.mjs';
export {KIT_META, KIT_VERSION, SPEC_VERSION, ARTIFACT_VERSION, kitCommit, kitIdentity, checkDeps, kitMismatch, verifyProject, pinProject} from '../pipeline/kit.mjs';
export {STAGE_ORDER} from '../pipeline/state.mjs';
export {
  loadSpec,
  validateSpec,
  defaultSpecV3,
  isV3Spec,
  V3_VERSION,
  SUPPORTED_SPEC_VERSIONS,
  COMPONENTS,
  COMPONENT_BY_ID,
  COMPONENT_IDS,
  LAYOUT_PRESETS,
  LAYOUT_AREAS,
  MOTION_IN,
  MOTION_OUT,
  ASSET_KINDS,
  ASSET_ROLES,
  AI_MEDIA_ALLOWED_ROLES,
  REGISTRY_THEMES,
  REGISTRY_TRANSITIONS,
  SCENE_NAMES,
} from '../../fc-spec/src/index.mjs';
export {listTemplates, getTemplate} from '../../fc-templates/src/index.mjs';
export {
  TOPIC_STATUSES,
  topicsFile,
  loadTopics,
  saveTopics,
  normalizeTopic,
  addTopic,
  getTopic,
  listTopics,
  parseCsv,
  importTopics,
  scoreTopic,
  pickTopic,
  useTopic,
  topicToBrief,
} from './topics.mjs';
export {INDUSTRIES_DIR, DEFAULT_INDUSTRY, industryPackFile, listIndustries, getIndustry, resolveIndustry, industryMatchScore, industryBonus, industryPromptBlock, topicComplianceHints} from './industry.mjs';
export {HOT_SOURCES, parseZhihu, parseBaidu, parseToutiao, parseBilibili, fetchHotSource, collectHotItems, hotToHeat, guessStructure, filterByIndustry, hotToTopic, expandHotTopic, fetchTopics, hotTopicId} from './hotlist.mjs';
export {topicToArticle, topicArticlePrompt, pickSearchKeyword} from './topicarticle.mjs';
export {briefProject, briefFromTopic, parseBriefJson, briefHelp} from './brief.mjs';
export {ARTICLE_DEFAULTS, extractJson, callArticleLLM, applyArticleDefaults, checkAccountBrief, checkArticleVerbatim, articleToBrief, articleToProject, writeBriefFile, readArticleFile, derivePublish, normalizePublish, checkPublish} from './article.mjs';
export {createFromArticle, allocateProjectId} from './create.mjs';
export {articleToV3, articleToV3Project, writeV3Project} from './v3.mjs';
export {articleToDirectorV4, articleToDirectorV4Project, buildV4Spec, directorV4Prompt, loadKnowledgeText, normalizeGeneratedRequests} from './director.mjs';
export {MEDIA_VIDEO_EXTS, MEDIA_IMAGE_EXTS, MEDIA_INDEX_FILE, probeMedia, buildMediaIndex, resolveMediaLibrary, autoDetectMediaLibrary, mediaLibraryPromptBlock, libraryDeclFor, expandHome} from './media.mjs';
export {SCRIPT_DEFAULTS, spokenChars, splitClauses, deFillTranscript, validateScript, scriptEmphasis, articleToScript, writeScriptFiles} from './scriptwriter.mjs';
export {ASR_MEDIA_EXTS, isMediaFile, transcribeMedia} from './asr.mjs';
export {srtTime, captionsToSrt, buildScriptMd, buildPublishMd, publishFromSpec, resolveBundleDir, runBundle} from '../pipeline/bundle.mjs';
export {
  briefToSpec,
  promptTemplate,
  STRUCTURE_NAMES,
  STRUCTURES,
  ORIENTATIONS,
  V3_GUIDE,
  analystPrompt,
  normalizeAnalysis,
  directorPrompt,
  normalizePlan,
  buildV3Spec,
  v3RepairPrompt,
  checkV3Verbatim,
  componentCatalog,
  layoutCatalog,
  componentSignature,
  v3VerbatimNorm,
  locateInArticle,
} from '../../fc-brain/src/index.mjs';
export {
  WINDOWS,
  AB_TYPES,
  metricsFile,
  loadMetrics,
  saveMetrics,
  normalizePercent,
  normalizeMetrics,
  deriveMetrics,
  durationBucket,
  recordMetrics,
  summarize,
  weeklyReport,
  abReport,
  abPlan,
  metricsOverview,
} from './metrics.mjs';
export {
  V4_VERSION,
  isV4Spec,
  compileV4,
  QUALITY_PROFILES,
  QUALITY_PROFILE_IDS,
  DEFAULT_QUALITY_PROFILE,
  normalizeQualityProfile,
  resolveQualityProfile,
  GEN_PREFIX,
  GENERATED_ID_RE,
  GENERATED_MANIFEST_REL,
  GENERATED_DIR_REL,
  GENERATED_REGISTRY_REL,
  readGeneratedManifest,
  readGeneratedDefs,
  generatedMap,
  isGeneratedActive,
} from '../../fc-spec/src/index.mjs';
export {migrateSpecData} from '../../fc-spec/src/migrate.mjs';
export {ATTEMPTS_DIR, ATTEMPTS_INDEX, makeAttempt, writeAttempts} from './attempts.mjs';
export {
  scanGeneratedSource,
  syncGenerated,
  probeGenerated,
  renderRegistrySource,
  degradeBeat,
} from '../pipeline/generated.mjs';
