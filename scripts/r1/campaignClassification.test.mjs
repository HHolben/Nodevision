// Nodevision/scripts/r1/campaignClassification.test.mjs
// Verify campaign outcomes preserve failures and distinguish unmet requirements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCampaignGroup, campaignExitCode } from './campaignClassification.mjs';

test('a timeout or reported failure overrides successful or blocked exit codes', () => {
  assert.equal(classifyCampaignGroup({ code:0 }), 'PASS');
  assert.equal(classifyCampaignGroup({ code:0, sawFailure:true }), 'FAIL');
  assert.equal(classifyCampaignGroup({ code:2, blockedExit:2, sawFailure:true }), 'FAIL');
  assert.equal(classifyCampaignGroup({ code:0, timedOut:true }), 'FAIL');
  assert.equal(classifyCampaignGroup({ code:0, sawBlocked:true }), 'BLOCKED');
  assert.equal(classifyCampaignGroup({ code:1, sawBlocked:true }), 'FAIL');
  assert.equal(classifyCampaignGroup({ code:null, sawBlocked:true }), 'FAIL');
  assert.equal(classifyCampaignGroup({ code:2, blockedExit:2 }), 'BLOCKED');
  assert.equal(classifyCampaignGroup({ code:2 }), 'FAIL');
});

test('campaign exit requires every mandatory group to pass', () => {
  assert.equal(campaignExitCode([{status:'PASS'},{status:'INFO'}]),0);
  assert.equal(campaignExitCode([{status:'PASS'},{status:'BLOCKED'}]),2);
  assert.equal(campaignExitCode([{status:'NOT IMPLEMENTED'}]),2);
  assert.equal(campaignExitCode([{status:'BLOCKED'},{status:'FAIL'}]),1);
});
