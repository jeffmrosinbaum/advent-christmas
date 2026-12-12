/* ===== Christmas Kindness Adventure: settings Mr. Jeff can change ===== */
window.APP_CONFIG = {
  /* Google Sheet link. Paste the Apps Script "Web app" URL here (ends in /exec).
     Leave it '' and the app works fully offline and sends nothing. */
  SHEET_ENDPOINT: '',

  /* Chapter unlock dates, Central time (America/Chicago). Day 1..4 */
  TIME_ZONE: 'America/Chicago',
  UNLOCK_DATES: ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'],

  /* Must Day 1 be finished before Day 2 opens (even after Day 2's date)? */
  REQUIRE_PREVIOUS_DAY: true,

  /* Read-aloud. Real narration = pre-recorded mp3 clips (audio/<level>/adventure<N>/, see README).
     Set USE_AUDIO_FILES to false to use only the browser's test voice. */
  USE_AUDIO_FILES: true,
  ALLOW_TEST_VOICE: true,

  /* How the child's typed name is spoken inside the story narration (see js/namevoice.js):
     'device' = pre-recorded story-voice clip for ~2,000 common names, else the tablet's own voice says the name.
     'kokoro' = same, but names not in the list are made ON the device in the story voice (one-time ~115 MB download). */
  NAME_VOICE: 'device',

  /* Which adventures are finished (pictures + narration) and can be handed out. Others are never assigned. */
  READY_ADVENTURES: { k1: [1, 2], grade2: [1, 2], grade34: [1, 2] },   // add k1: [1, 2] and grade2: [1, 2] as those finish

  /* Optional AI answer matching (not set up yet). Leave ''. */
  AI_MATCH_ENDPOINT: '',

  /* Story pictures: art/<level>/adventure<N>/<page id>.webp (ART_EXT; see README, "Artwork"). */
  ART_EXT: 'webp',

  SIGNATURE: 'Mr. Jeff, STEM Lab'
};
