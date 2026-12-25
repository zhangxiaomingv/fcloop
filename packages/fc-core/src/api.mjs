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
