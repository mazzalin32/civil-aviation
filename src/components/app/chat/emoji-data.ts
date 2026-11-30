/** [emoji, space-separated search words] — a curated set for chat (no external emoji library). */
type Entry = readonly [string, string];

export const EMOJI_CATEGORIES: { id: string; label: string; icon: string; emojis: readonly Entry[] }[] = [
  {
    id: "smileys",
    label: "Smileys & people",
    icon: "😀",
    emojis: [
      ["😀", "grin smile happy"], ["😃", "smile happy joy"], ["😄", "smile laugh happy"], ["😁", "grin beam"], ["😆", "laugh squint"],
      ["😅", "sweat laugh relief"], ["🤣", "rofl laugh floor"], ["😂", "joy tears laugh"], ["🙂", "slight smile"], ["🙃", "upside down"],
      ["😉", "wink"], ["😊", "blush smile"], ["😇", "angel halo innocent"], ["🥰", "love hearts adore"], ["😍", "heart eyes love"],
      ["🤩", "star struck wow"], ["😘", "kiss blow"], ["😗", "kiss"], ["😚", "kiss closed eyes"], ["😋", "yum tasty"],
      ["😛", "tongue"], ["😜", "wink tongue silly"], ["🤪", "zany crazy"], ["😝", "tongue squint"], ["🤗", "hug"],
      ["🤭", "oops giggle hand mouth"], ["🤫", "shush quiet secret"], ["🤔", "thinking hmm"], ["🤐", "zipper mouth secret"], ["🤨", "raised eyebrow skeptical"],
      ["😐", "neutral"], ["😑", "expressionless"], ["😶", "no mouth speechless"], ["😏", "smirk"], ["😒", "unamused"],
      ["🙄", "eye roll"], ["😬", "grimace awkward"], ["😮‍💨", "exhale sigh relief"], ["🤥", "lying pinocchio"], ["😌", "relieved calm"],
      ["😔", "pensive sad"], ["😪", "sleepy"], ["🤤", "drool"], ["😴", "sleep zzz"], ["😷", "mask sick"],
      ["🤒", "thermometer sick fever"], ["🤕", "bandage hurt"], ["🤢", "nauseated sick"], ["🤮", "vomit"], ["🥵", "hot"],
      ["🥶", "cold freezing"], ["😵", "dizzy"], ["🤯", "mind blown exploding"], ["🥳", "party celebrate"], ["😎", "cool sunglasses"],
      ["🤓", "nerd glasses"], ["🧐", "monocle inspect"], ["😕", "confused"], ["😟", "worried"], ["🙁", "frown"],
      ["😮", "surprised open mouth wow"], ["😯", "hushed"], ["😲", "astonished shocked"], ["😳", "flushed embarrassed"], ["🥺", "pleading puppy"],
      ["😦", "frown open mouth"], ["😧", "anguished"], ["😨", "fearful scared"], ["😰", "anxious sweat"], ["😥", "sad relieved"],
      ["😢", "cry sad tear"], ["😭", "sob crying loud"], ["😱", "scream fear"], ["😖", "confounded"], ["😣", "persevere"],
      ["😞", "disappointed"], ["😓", "downcast sweat"], ["😩", "weary"], ["😫", "tired"], ["🥱", "yawn"],
      ["😤", "triumph huff steam"], ["😡", "angry pout"], ["😠", "angry"], ["🤬", "swearing cursing"], ["😈", "devil smile"],
      ["💀", "skull dead"], ["💩", "poop"], ["🤡", "clown"], ["👻", "ghost"], ["👽", "alien"],
      ["🤖", "robot"], ["🙈", "see no evil monkey"], ["🙉", "hear no evil monkey"], ["🙊", "speak no evil monkey"],
    ],
  },
  {
    id: "gestures",
    label: "Hands & gestures",
    icon: "👍",
    emojis: [
      ["👍", "thumbs up yes ok good like"], ["👎", "thumbs down no bad dislike"], ["👌", "ok perfect"], ["🤌", "pinched fingers"], ["✌️", "victory peace"],
      ["🤞", "crossed fingers luck"], ["🤟", "love you"], ["🤘", "rock horns"], ["🤙", "call me shaka"], ["👈", "point left"],
      ["👉", "point right"], ["👆", "point up"], ["👇", "point down"], ["☝️", "index up"], ["✋", "raised hand stop"],
      ["🤚", "raised back hand"], ["🖐️", "hand splayed"], ["🖖", "vulcan spock"], ["👋", "wave hello goodbye"], ["🤝", "handshake deal agree"],
      ["🙏", "pray thanks please folded hands"], ["👏", "clap applause bravo"], ["🙌", "raised hands celebrate praise"], ["👐", "open hands"], ["🤲", "palms up"],
      ["💪", "muscle strong flex"], ["✍️", "writing sign"], ["🫡", "salute"], ["🫶", "heart hands"], ["🫰", "snap money fingers"],
      ["👀", "eyes look watching"], ["🧠", "brain think"], ["🗣️", "speaking head talk"], ["👤", "person silhouette"], ["👥", "people group team"],
    ],
  },
  {
    id: "symbols",
    label: "Hearts & symbols",
    icon: "❤️",
    emojis: [
      ["❤️", "red heart love"], ["🧡", "orange heart"], ["💛", "yellow heart"], ["💚", "green heart"], ["💙", "blue heart"],
      ["💜", "purple heart"], ["🖤", "black heart"], ["🤍", "white heart"], ["💔", "broken heart"], ["💕", "two hearts"],
      ["💯", "hundred perfect"], ["✅", "check done tick yes"], ["☑️", "checked box"], ["✔️", "check mark"], ["❌", "cross no wrong"],
      ["❎", "cross mark button"], ["⭕", "circle"], ["❗", "exclamation important"], ["❓", "question"], ["‼️", "double exclamation"],
      ["⚠️", "warning caution"], ["🚫", "prohibited no"], ["⛔", "no entry"], ["🔥", "fire hot lit"], ["✨", "sparkles new"],
      ["⭐", "star"], ["🌟", "glowing star"], ["💥", "boom collision"], ["💫", "dizzy star"], ["💬", "speech bubble comment"],
      ["💭", "thought bubble"], ["🔔", "bell notify"], ["🔕", "bell off mute"], ["📌", "pin pushpin"], ["📍", "round pushpin location"],
      ["➕", "plus add"], ["➖", "minus"], ["➡️", "arrow right"], ["⬅️", "arrow left"], ["⬆️", "arrow up"],
      ["⬇️", "arrow down"], ["🔁", "repeat"], ["🔄", "refresh arrows"], ["♻️", "recycle"], ["🆗", "ok button"],
      ["🆕", "new"], ["🔴", "red circle"], ["🟠", "orange circle"], ["🟡", "yellow circle"], ["🟢", "green circle"],
      ["🔵", "blue circle"], ["⚪", "white circle"], ["⚫", "black circle"],
    ],
  },
  {
    id: "work",
    label: "Work & legal",
    icon: "⚖️",
    emojis: [
      ["⚖️", "scales justice law legal balance"], ["🏛️", "court building classical"], ["📜", "scroll document"], ["📄", "page document"], ["📃", "page curl"],
      ["📑", "bookmark tabs"], ["📂", "open folder"], ["📁", "folder"], ["🗂️", "card index dividers"], ["🗃️", "card file box"],
      ["📎", "paperclip attach"], ["🖇️", "linked paperclips"], ["📝", "memo note write"], ["✏️", "pencil edit"], ["🖊️", "pen"],
      ["🔏", "lock pen sign"], ["🔒", "locked secure confidential"], ["🔓", "unlocked"], ["🔑", "key"], ["🛡️", "shield protect"],
      ["📅", "calendar date"], ["📆", "tear off calendar"], ["⏰", "alarm clock deadline"], ["⏳", "hourglass waiting"], ["⌛", "hourglass done"],
      ["🕐", "one o'clock time"], ["📧", "email mail"], ["📨", "incoming envelope"], ["📞", "phone call"], ["📱", "mobile phone"],
      ["💻", "laptop computer"], ["🖨️", "printer"], ["📊", "bar chart report"], ["📈", "chart increasing up"], ["📉", "chart decreasing down"],
      ["💰", "money bag"], ["💵", "dollar cash"], ["💳", "credit card payment"], ["🧾", "receipt invoice"], ["🏦", "bank"],
      ["✈️", "airplane aviation flight"], ["🛫", "departure takeoff"], ["🛬", "arrival landing"], ["🧳", "luggage"], ["🏢", "office building"],
      ["🔍", "search magnifier"], ["🔎", "search right"], ["📣", "megaphone announce"], ["📢", "loudspeaker"], ["🎯", "target goal bullseye"],
      ["🚀", "rocket launch"], ["💡", "idea light bulb"], ["🛠️", "tools"], ["⚙️", "gear settings"], ["🔧", "wrench"],
      ["🏆", "trophy win"], ["🥇", "gold medal first"], ["🎉", "party popper celebrate"], ["🎊", "confetti"], ["🎁", "gift"],
    ],
  },
  {
    id: "nature",
    label: "Food & nature",
    icon: "☕",
    emojis: [
      ["☕", "coffee tea"], ["🍵", "tea"], ["🍺", "beer"], ["🍷", "wine"], ["🥂", "cheers clink toast"],
      ["🍕", "pizza"], ["🍔", "burger"], ["🍟", "fries"], ["🌮", "taco"], ["🍎", "apple"],
      ["🍌", "banana"], ["🍉", "watermelon"], ["🥑", "avocado"], ["🍰", "cake"], ["🍪", "cookie"],
      ["🌞", "sun"], ["🌙", "moon night"], ["⭐", "star night"], ["🌈", "rainbow"], ["☁️", "cloud"],
      ["🌧️", "rain"], ["⛈️", "storm thunder"], ["❄️", "snow"], ["🌍", "earth africa globe"], ["🌳", "tree"],
      ["🌸", "blossom flower"], ["🌹", "rose"], ["🐶", "dog"], ["🐱", "cat"], ["🦁", "lion"],
      ["🐘", "elephant"], ["🦒", "giraffe"], ["🦅", "eagle bird"], ["🐦", "bird"], ["🐢", "turtle slow"],
    ],
  },
  {
    id: "flags",
    label: "Flags",
    icon: "🇺🇬",
    emojis: [
      ["🇺🇬", "uganda flag"], ["🇰🇪", "kenya flag"], ["🇹🇿", "tanzania flag"], ["🇷🇼", "rwanda flag"], ["🇧🇮", "burundi flag"],
      ["🇨🇩", "congo drc flag"], ["🇸🇸", "south sudan flag"], ["🇿🇦", "south africa flag"], ["🇳🇬", "nigeria flag"], ["🇪🇹", "ethiopia flag"],
      ["🇬🇧", "united kingdom uk flag"], ["🇺🇸", "united states usa flag"], ["🇪🇺", "european union flag"], ["🇫🇷", "france flag"], ["🇩🇪", "germany flag"],
      ["🇨🇳", "china flag"], ["🇮🇳", "india flag"], ["🇦🇪", "uae emirates flag"], ["🏁", "chequered flag finish"], ["🚩", "red flag"],
    ],
  },
];

/** Every emoji once, for searching across categories. */
export const ALL_EMOJIS: readonly Entry[] = (() => {
  const seen = new Set<string>();
  const out: Entry[] = [];
  for (const c of EMOJI_CATEGORIES) {
    for (const e of c.emojis) {
      if (seen.has(e[0])) continue;
      seen.add(e[0]);
      out.push(e);
    }
  }
  return out;
})();
