// Praise for a finished puzzle: a big headline and a short line under it.
// {n} becomes the number of pieces. Written for Jiggy, for teens.
export const PRAISE = [
  ['Nailed it!', 'All {n} pieces, right where they belong.'],
  ['You did that!', '{n} pieces. Zero quitting.'],
  ['Legend.', 'Every single piece found its home.'],
  ['Puzzle crushed!', 'That took focus, and you brought it.'],
  ['Look at that!', 'You built the whole picture, piece by piece.'],
  ['So satisfying.', 'The last piece always feels the best.'],
  ['Done and done!', '{n} pieces in the books.'],
  ['Big win!', 'Patience just paid off.'],
  ['Masterpiece.', 'Take a second and enjoy the view.'],
  ['Way to go!', 'You stuck with it to the very last piece.'],
  ['Clean finish!', 'Not one piece left behind.'],
  ['Unstoppable.', '{n} pieces down. What can stop you now?'],
  ['That was all you.', 'Every piece, every edge, every corner.'],
  ['Picture perfect!', 'You put the whole thing together.'],
  ['Boom. Finished.', 'Hard parts included.'],
  ['Champion move.', 'You finished what you started.'],
  ['Pro level!', 'Your eyes and your patience made this.'],
  ['You got it!', 'The boring blue pieces never stood a chance.'],
  ['Smooth.', '{n} pieces, one finished picture.'],
  ['Proud of you!', 'Finishing is a skill, and you have it.'],
  ['Wow, look at you!', 'From a pile of pieces to this.'],
  ['Mission complete.', 'Every piece reported for duty.'],
  ['Crushed it!', 'That focus is going to take you places.'],
  ['Brilliant!', 'Your brain just did a full workout.'],
  ['All the way!', 'You did not stop until it was done.'],
  ['Superstar.', '{n} pieces, perfectly placed.'],
  ['Victory!', 'Enjoy it. You earned this one.'],
  ['Locked in!', 'That is what finishing looks like.'],
  ['Awesome work!', 'Small steps, one big picture.'],
  ['Fantastic!', 'Now that is how it is done.'],
  ['Puzzle master.', 'Edges, middle, last piece. You handled it all.'],
  ['Yes!', 'The whole picture, built by you.'],
  ['Incredible!', '{n} pieces and you found every one.'],
  ['You finished!', 'Remember this feeling next time something is hard.'],
  ['On fire!', 'Ready for the next one?'],
  ['Beautiful.', 'Take it in. You made this happen.'],
];

// Praise goes round in a fixed shuffled order, like the quotes (13 shares no
// factor with the count, so every line comes up once before any repeats).
export function praiseAt(i, n) {
  const len = PRAISE.length;
  const [big, small] = PRAISE[(((i * 13) % len) + len) % len];
  return { big, small: small.replace('{n}', String(n)) };
}
