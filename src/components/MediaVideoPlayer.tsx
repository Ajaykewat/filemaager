import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { useAppStore } from '@/store/useAppStore';
import { formatDuration } from '@/utils/format';

interface MediaVideoPlayerProps {
  uri: string;
  duration: number;
  isActive: boolean;
  autoPlay: boolean;
}

function syncPlayerMuted(instance: VideoPlayer, muted: boolean): void {
  instance.muted = muted;
}

export function MediaVideoPlayer({
  uri,
  duration,
  isActive,
  autoPlay,
}: MediaVideoPlayerProps) {
  const videosMuted = useAppStore((s) => s.videosMuted);
  const toggleVideosMuted = useAppStore((s) => s.toggleVideosMuted);
  const [pausedByUser, setPausedByUser] = useState(false);

  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.muted = videosMuted;
  });

  // Sync global speaker preference whenever user toggles audio or scrolls to another video
  useEffect(() => {
    syncPlayerMuted(player, videosMuted);
  }, [player, videosMuted]);

  useEffect(() => {
    if (isActive && autoPlay && !pausedByUser) {
      syncPlayerMuted(player, videosMuted);
      player.play();
    } else {
      player.pause();
    }
  }, [isActive, autoPlay, pausedByUser, player, videosMuted]);

  const togglePlay = () => {
    if (player.playing) {
      player.pause();
      setPausedByUser(true);
    } else {
      syncPlayerMuted(player, videosMuted);
      player.play();
      setPausedByUser(false);
    }
  };

  return (
    <Pressable style={styles.container} onPress={togglePlay}>
      <VideoView
        style={StyleSheet.absoluteFill}
        player={player}
        contentFit="cover"
        nativeControls={false}
      />

      {pausedByUser && (
        <View style={styles.playOverlay} pointerEvents="none">
          <View style={styles.playCircle}>
            <Ionicons name="play" size={34} color="#FFFFFF" />
          </View>
        </View>
      )}

      <View style={styles.videoBadges}>
        <View style={styles.durationPill}>
          <Ionicons name="videocam" size={13} color="#FFFFFF" />
          <Text style={styles.durationText}>{formatDuration(duration)}</Text>
        </View>

        <Pressable
          style={[
            styles.muteBtn,
            !videosMuted && styles.unmutedBtn,
          ]}
          onPress={(e) => {
            e.stopPropagation();
            toggleVideosMuted();
          }}
          hitSlop={10}
        >
          <Ionicons
            name={videosMuted ? 'volume-mute' : 'volume-high'}
            size={16}
            color="#FFFFFF"
          />
        </Pressable>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  playOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  videoBadges: {
    position: 'absolute',
    top: 16,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  durationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  durationText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  muteBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unmutedBtn: {
    backgroundColor: 'rgba(99,102,241,0.88)',
  },
});
