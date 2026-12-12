return {
    -- Inline image display in the terminal.
    -- image.nvim has no iTerm2 backend, but iTerm2 (3.5+) supports the
    -- Sixel graphics protocol, so we use the "sixel" backend.
    -- Requires: ImageMagick (`brew install imagemagick`, sixel-capable)
    -- and `set -g allow-passthrough on` in tmux.conf.
    "3rd/image.nvim",

    opts = {
        backend = "sixel",
        processor = "magick_cli",
        -- Only show images in the active tmux window (needs `visual-activity off`)
        tmux_show_only_in_active_window = false,
    },
}