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
export {loadSpec, validateSpec} from '../../fc-spec/src/index.mjs';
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
export {briefProject, briefFromTopic, parseBriefJson, briefHelp} from './brief.mjs';
export {ARTICLE_DEFAULTS, extractJson, callArticleLLM, applyArticleDefaults, checkAccountBrief, checkArticleVerbatim, articleToBrief, articleToProject, writeBriefFile, readArticleFile, derivePublish, normalizePublish, checkPublish} from './article.mjs';
export {createFromArticle, allocateProjectId} from './create.mjs';
export {srtTime, captionsToSrt, buildScriptMd, buildPublishMd, publishFromSpec, resolveBundleDir, runBundle} from '../pipeline/bundle.mjs';
export {briefToSpec, promptTemplate, STRUCTURE_NAMES, STRUCTURES} from '../../fc-brain/src/index.mjs';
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
