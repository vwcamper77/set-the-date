const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs } = require('firebase/firestore');

const PROJECT_ID = 'set-the-date-rules-test';
let testEnv;

test.before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(path.join(__dirname, '../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

test.after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await setDoc(doc(db, 'polls/poll1'), {
      eventTitle: 'Dinner',
      organiserEmail: 'host@example.com',
      editToken: 'secret-token',
      dates: ['2027-02-01T00:00:00.000Z'],
    });
    await setDoc(doc(db, 'polls/poll1/votes/guest@example.com'), {
      name: 'guest',
      email: 'guest@example.com',
      votes: { '2027-02-01': 'yes' },
    });
  });
});

test('clients cannot read, list, create, update or delete polls', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'polls/poll1')));
  await assertFails(getDocs(collection(db, 'polls')));
  await assertFails(setDoc(doc(db, 'polls/poll2'), { eventTitle: 'Hack' }));
  await assertFails(updateDoc(doc(db, 'polls/poll1'), { eventTitle: 'Hacked' }));
  await assertFails(deleteDoc(doc(db, 'polls/poll1')));
});

test('clients can read votes for a known poll but cannot delete them', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(getDoc(doc(db, 'polls/poll1/votes/guest@example.com')));
  await assertSucceeds(getDocs(collection(db, 'polls/poll1/votes')));
  await assertFails(deleteDoc(doc(db, 'polls/poll1/votes/guest@example.com')));
});

test('voters can create or update only the vote whose id matches their email', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertSucceeds(
    setDoc(doc(db, 'polls/poll1/votes/alex@example.com'), {
      name: 'alex',
      displayName: 'Alex',
      email: 'alex@example.com',
      votes: { '2027-02-01': 'maybe' },
      message: 'Looking forward to it',
    })
  );
  await assertSucceeds(
    updateDoc(doc(db, 'polls/poll1/votes/alex@example.com'), {
      votes: { '2027-02-01': 'yes' },
    })
  );
  await assertFails(
    setDoc(doc(db, 'polls/poll1/votes/alex@example.com'), {
      name: 'alex',
      email: 'other@example.com',
      votes: { '2027-02-01': 'yes' },
    })
  );
  await assertFails(
    setDoc(doc(db, 'polls/poll1/votes/not-an-email'), {
      name: 'alex',
      email: 'not-an-email',
    })
  );
});

test('clients cannot read organiser secrets or unused suggestion collections', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, 'pollSecrets/poll1')));
  await assertFails(getDocs(collection(db, 'polls/poll1/suggestions')));
  await assertFails(setDoc(doc(db, 'polls/poll1/suggestions/s1'), { message: 'hi' }));
});
