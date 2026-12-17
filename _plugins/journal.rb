require 'cgi'

Jekyll::Hooks.register :site, :post_read do |site|
  site.collections.fetch('notes').docs.select!(&:write?)
  site.config['journal']['waline_url'] = ENV['WALINE_URL'] if ENV.key?('WALINE_URL')
end

module JournalFilters
  def journal_text(content)
    normalize_whitespace(CGI.unescapeHTML(strip_html(content)))
  end

  def journal_title(entry)
    return entry['title'] unless entry['collection'] == 'notes'

    text = entry['share_title'] || entry['description']
    return truncate(text, 60, '…') if text

    opening = journal_text(entry['content'])
    return opening if opening.length <= 60

    sentence = opening[0, 60].match(/\A.{12,59}(?:[。！？]|[.!?](?=\s))/)
    sentence ? sentence[0] : truncate(opening, 60, '…')
  end
end

Liquid::Template.register_filter(JournalFilters)
