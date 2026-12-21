import {campaignDrafts} from '../workers/api-core/src/missions';

// Print a founder preview without touching D1, contacting a provider or recording a decision.
console.log('# StambhaOne • Price comparison campaign\n');
console.log('Drafts for review only. No approval, delivery or media creation is implied.\n');
for (const draft of campaignDrafts()) {
  console.log('## ' + draft.metadata.channel + ' — ' + draft.metadata.format + '\n');
  console.log(draft.body + '\n');
}
