// Split-World Gravity Sandbox VR: page chrome (the Back button), same pattern as the Gravity Force Lab and Night Sky.
import { forwardStudyQuery } from "../board-return.js?v=20261022a";
document.getElementById("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  forwardStudyQuery(location.search);
  location.href = "study.html" + location.search;
});
