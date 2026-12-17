package com.fortuneterm.journeyledger.service;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AvatarService {
    private static final int SIZE = 256;
    private static final int MAX_BYTES = 512 * 1024;
    private final Path directory;

    public AvatarService(@Value("${journeyledger.avatar-directory:${user.home}/.journeyledger/avatars}") String directory) {
        this.directory = Path.of(directory);
    }

    public byte[] read(long userId) throws IOException {
        try {
            return Files.readAllBytes(pathFor(userId));
        } catch (NoSuchFileException exception) {
            return null;
        }
    }

    public void update(long userId, MultipartFile upload) throws IOException {
        BufferedImage image = readPng(upload);
        Files.createDirectories(directory);
        Path source = Files.createTempFile(directory, "avatar-", ".png");
        Path output = null;
        try {
            output = Files.createTempFile(directory, "avatar-", ".webp");
            // Re-encode pixels without passing any uploaded metadata to the encoder.
            ImageIO.write(image, "png", source.toFile());
            encodeWebp(source, output);
            Files.move(output, pathFor(userId), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(source);
            if (output != null) Files.deleteIfExists(output);
        }
    }

    private BufferedImage readPng(MultipartFile upload) throws IOException {
        if (upload.isEmpty() || upload.getSize() > MAX_BYTES) {
            throw invalidImage();
        }
        try (var input = upload.getInputStream(); var imageInput = ImageIO.createImageInputStream(input)) {
            var readers = ImageIO.getImageReaders(imageInput);
            if (!readers.hasNext()) throw invalidImage();
            var reader = readers.next();
            try {
                reader.setInput(imageInput, true, true);
                if (!reader.getFormatName().equalsIgnoreCase("png")
                        || reader.getWidth(0) != SIZE || reader.getHeight(0) != SIZE) {
                    throw invalidImage();
                }
                return reader.read(0);
            } finally {
                reader.dispose();
            }
        } catch (IOException exception) {
            throw invalidImage();
        }
    }

    private void encodeWebp(Path source, Path output) throws IOException {
        Process encoder = new ProcessBuilder("cwebp", "-quiet", "-q", "82", "-metadata", "none",
                source.toString(), "-o", output.toString())
                .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                .redirectError(ProcessBuilder.Redirect.DISCARD)
                .start();
        try {
            if (!encoder.waitFor(10, TimeUnit.SECONDS) || encoder.exitValue() != 0 || Files.size(output) == 0) {
                throw new IOException("Avatar WebP encoding failed");
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IOException("Avatar encoding interrupted", exception);
        } finally {
            if (encoder.isAlive()) encoder.destroyForcibly();
        }
    }

    private Path pathFor(long userId) {
        return directory.resolve(userId + ".webp");
    }

    private ResponseStatusException invalidImage() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Expected a 256 × 256 PNG under 512 KB");
    }
}
