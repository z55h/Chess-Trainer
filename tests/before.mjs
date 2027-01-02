// An account as the code made it while the site was still called One Mistake, at z55h.github.io. Never make these again: they stand for the real accounts of that time.
import { createHash } from 'node:crypto';
export const BEFORE = {
  token: 'TTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTTT',
  user: 'MB0-vTB7r9fNIk9Xbl3gMg',
  code: 'XG0Z-Q2KF-9QAT-5QD9-22N1-YDMG',
  key: '2QxvcuwkttwAPPaGi83tDdQtWeAYaZDN54uqIw0Ne7w',
  asked: 'Ot0lE_6nonNGFQvYbzHcetxgEIM_aCDAu_lUOAMXL_E',
  prf: 'DrDsCSAohtDnEMg_7lB__dvIU_RDYxWjDkNFEmj35BI',
  rid: 'xfbtwvrAp6u8v2ZrL-Bg8A',
  rauth: 'sE9Q-xNmhh6SEw6eTnCXlb_MjTkhVO8EeaAaaQrFSJY',
  rwrap: 'Zvp-murl9hZV4V9rywCDsfVmT7n6Av0HFydb_e0Cn-J5_H-_jqqLfVzpX24RFDDH8MXQ8f8eXA--3nD0Lsvcpw8r99mJHYUt7ZMPLIkegfVsGxBJ3Jwg-_s7dB-D',
  wrap: 'vhM73lXCv6ps13vdhvj1apNGxtvdE02pmmG4fLbumquz_2fqBlPOD02SmtjbbE1_ya9DailMu6qxLEjPVAlJ7Z0R9MpUZTKEAYyqM_eKiOm28wGVUcJoxYpyO_U0',
  player: 'li:tester:all',
  box: 'vIo2NpRtnvqomTUA/p',
  secret: 'HHQ5h9lGoneOs6AvLkSqO8x_wMHyn6fpN6XE3qtDF1ielG7g_XtKLSJrAUk1s4azcvLjqWNOpBvzuMbRDag1shAXa_6JZrurfAaSLgpsRPAt6H-ndPshRK1p1DJWI7ut',
  data: '0Y5vtuZpMyFHTLqhBRTOOrzpnwJrC6_hbHkxT3BjnNijdE7oVC6zLfJbEkCT0BCbURdzVUUsH0wL6sglPjAlAWOhCYg6SQ',
  sealed: 'AQSkfYAqBOCbb97Jk2cjb-I8jLJipf3Ed3DruC_Epr_A28fusJ5aW2Z8ilxr_9oG_YT2YQaX7qdnx6XpYAscT491iMCY0DhxB9w1jpGgHAaM34byxLoeqAfhmoAmoMHecRPjKjy43bMxRBpdkwW3Wx0eDQ-TS6kFHX7z3osVPzk6o5F2O8P2avE',
};
// puts it into a server's database, as it was
export async function settle(s) {
  await s.call('POST', '/begin', {}); const sha = x => createHash('sha256').update(x).digest('base64url');
  s.run('INSERT INTO users VALUES (?1, 1, ?2, ?3, ?4)', [BEFORE.user, BEFORE.rid, sha(BEFORE.rauth), BEFORE.rwrap]); s.run('INSERT INTO boxes VALUES (?1, ?2, 1, ?3, ?4)', [BEFORE.user, BEFORE.box, BEFORE.data.length, BEFORE.data]);
  s.run('INSERT INTO sessions VALUES (?1, ?2, 4000000000)', [sha(BEFORE.token), BEFORE.user]);
}
