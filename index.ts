import { calculateSites } from "./source";
import { runClimate } from "./utils/01-climate-env";
import { runMed } from "./utils/02-med-health";
import { runCsAIEthics } from "./utils/03-cs-ai-ethics";
import { runPhysicsAstro } from "./utils/04-physics-astro";
import { runChemistry } from "./utils/05-chem-materials";
import { runPsychologyBehavioral } from "./utils/06-psych-behav-econ";
import { runPoliticalSciencePolicy } from "./utils/07-poli-sci-policy";
import { runSocioDemographics } from "./utils/08-socio-demo";
import { runEconomicsMarket } from "./utils/09-econ-market";
import { runHistoricalAnalysis } from "./utils/10-hist-analysis";
import { runPhilosophyEthics } from "./utils/11-phil-ethics";
import { runLiteratureCulture } from "./utils/12-lit-culture";
import { runLinguisticsLanguage } from "./utils/13-ling-lang";
import { runLegalCaseLaw } from "./utils/14-legal-case-law";
import { runEducationPedagogy } from "./utils/15-edu-pedagogy";
import { runBusinessManagement } from "./utils/16-biz-mgmt";
import { runEngineeringTechnology } from "./utils/17-eng-tech";
import { runBiomedicalEthics } from "./utils/18-bio-med-ethics";
import { runPrivacyTechPolicy } from "./utils/19-privacy-tech-policy";
import { runGlobalDevelopmentIntlRel } from "./utils/20-global-dev-intl-rel";

// }

async function main() {
  await calculateSites();

  // runPoliticalSciencePolicy();
  // runSocioDemographics();
  // Batch 1: Science & Technology
  // await Promise.all([
  //   runChemistry(),
  // runMed();
  // runCsAIEthics();
  // runPhysicsAstro();
  //   runClimate(),
  // ]);
  //
  // // Batch 2: Ethics & Business
  // await Promise.all([
  // runBiomedicalEthics();
  // runBusinessManagement();
  // runEconomicsMarket();
  //
  // runEducationPedagogy();
  // runEngineeringTechnology();
  // ]);
  //
  // // Batch 3: Global & Social Sciences
  // await Promise.all([
  //   runLinguisticsLanguage(),
  //   runLegalCaseLaw(),
  //
  //
  // runLiteratureCulture();
  // runPhilosophyEthics();
  // runGlobalDevelopmentIntlRel();
  // runHistoricalAnalysis();
  // ]);
  //
  // // Batch 4: Policy & Psychology
  // await Promise.all([
  // runPhilosophyEthics();
  //
  // runPrivacyTechPolicy();
  // runPsychologyBehavioral();
  // ]);
}
main()
  .then((v) => {
    console.log("Hello God!", v);
  })
  .catch((e) => {
    console.log(e, "error");
  });
