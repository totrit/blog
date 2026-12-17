Jekyll::Hooks.register :posts, :post_init do |post|
  next unless File.exist?(post.site.in_source_dir('.git'))

  command = ['git', '-C', post.site.source, 'log', '-2', '--format=%ai', '--', post.relative_path]
  latest, previous = IO.popen(command, &:readlines)
  post.data['last_modified_at'] = latest.strip if previous
end
