// The video of each lesson that has one: its address and the chapter times in seconds.
// `src` can be any MP4 address, so the files can move to a video host without other changes.
export const VIDEOS = {
  c02: {
    src: '/demo/lesson-02.mp4',
    chapters: [[0, 'Introduction'], [48, 'What you need'], [76, 'The breadboard'], [192, 'The LED'], [228, 'The resistor'], [252, 'Build the circuit'], [382, 'The code'], [538, 'Run it'], [563, 'Recap'], [660, 'Your challenge']],
  },
};

// Lessons with a marked quiz: [question, choices, number of the right choice]. The others show
// their questions for the student to answer aloud or in a notebook.
export const QUIZZES = {
  c02: [
    ['Which LED leg goes towards the pin?', ['The short leg', 'The long leg', 'Either leg'], 1],
    ['Why do we use a resistor?', ['It limits the current, so the LED is not damaged', 'It makes the LED brighter', 'It stores the program'], 0],
    ['What does delay(500) do?', ['Waits 500 seconds', 'Blinks 500 times', 'Waits half a second'], 2],
  ],
};
