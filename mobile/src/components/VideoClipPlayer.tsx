import React, { useEffect } from "react";
import { StyleProp, ViewStyle } from "react-native";
import { useVideoPlayer, VideoView } from "expo-video";

interface VideoClipPlayerProps {
  uri: string;
  shouldPlay?: boolean;
  loop?: boolean;
  nativeControls?: boolean;
  style?: StyleProp<ViewStyle>;
}

export default function VideoClipPlayer({
  uri,
  shouldPlay = true,
  loop = true,
  nativeControls = true,
  style,
}: VideoClipPlayerProps) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = loop;
    if (shouldPlay) {
      p.play();
    }
  });

  useEffect(() => {
    if (shouldPlay) {
      player.play();
    } else {
      player.pause();
    }
  }, [player, shouldPlay]);

  return (
    <VideoView
      player={player}
      style={style}
      contentFit="contain"
      nativeControls={nativeControls}
    />
  );
}
