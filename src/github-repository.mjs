/**
 * GitHub リポジトリ単位グループ化のルール定義。
 * core と popup-logic の両方から使うため、依存を持たない独立モジュールにしている。
 */

const GITHUB_REPOSITORY_RULE_ID = "std:github-repository";
const GITHUB_REPOSITORY_RULE_NAME = "GitHub リポジトリ";

/**
 * GitHub のリポジトリ単位グループ化に使う動的ルール。
 * @returns {{id: string, name: string, color: string, patterns: RegExp[], source: string, dynamic: string}}
 */
function createGitHubRepositoryRule() {
  return {
    id: GITHUB_REPOSITORY_RULE_ID,
    name: GITHUB_REPOSITORY_RULE_NAME,
    color: "purple",
    patterns: [],
    source: "standard",
    dynamic: "github-repository",
  };
}

/**
 * GitHub リポジトリルールを標準 GitHub ルールの直前に差し込む。
 * @param {object[]} rules
 */
function insertGitHubRepositoryRule(rules) {
  const githubIndex = rules.findIndex((rule) => rule.id === "std:GitHub" || rule.name === "GitHub");
  const repositoryRule = createGitHubRepositoryRule();
  if (githubIndex === -1) {
    rules.push(repositoryRule);
  } else {
    rules.splice(githubIndex, 0, repositoryRule);
  }
}

export {
  GITHUB_REPOSITORY_RULE_ID,
  GITHUB_REPOSITORY_RULE_NAME,
  createGitHubRepositoryRule,
  insertGitHubRepositoryRule,
};
